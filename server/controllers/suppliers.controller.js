const pool = require("../config/db");

const PHONE_PATTERN = /^\+?[0-9\-\s]{7,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function readField(body, name) {
  const aliases = {
    TransactionID: ["TransactionID", "transactionId", "transactionID"]
  };
  const matchingAlias = aliases[name]?.find((alias) => body[alias] !== undefined);
  if (matchingAlias) return body[matchingAlias];
  const lowerName = name.charAt(0).toLowerCase() + name.slice(1);
  return body[name] !== undefined ? body[name] : body[lowerName];
}

function formatDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function supplierFromRow(row) {
  return {
    id: row.SupplierID,
    name: row.SupplierName,
    contact: row.ContactPerson,
    phone: row.Phone,
    email: row.Email,
    address: row.Address,
    status: row.Status,
    averageRating: row.averageRating === null || row.averageRating === undefined ? null : Number(row.averageRating),
    lowRating: row.unroundedAverageRating !== null && row.unroundedAverageRating !== undefined
      ? Number(row.unroundedAverageRating) < 2.0
      : row.averageRating !== null && row.averageRating !== undefined && Number(row.averageRating) < 2.0,
    evaluationCount: Number(row.evaluationCount || 0),
    linkedGoodsCount: Number(row.linkedGoodsCount || 0)
  };
}

function evaluationFromRow(row) {
  return {
    evaluationId: row.EvaluationID,
    supplierId: row.SupplierID,
    transactionId: row.TransactionID,
    userId: row.UserID,
    username: row.Username || null,
    qualityRating: Number(row.QualityRating),
    deliverySpeedRating: Number(row.DeliverySpeedRating),
    date: formatDate(row.EvaluationDate)
  };
}

async function nextSupplierId(executor = pool) {
  // Supplier IDs follow the existing S001 format.
  const [rows] = await executor.execute(
    "SELECT COALESCE(MAX(CAST(SUBSTRING(SupplierID, 2) AS UNSIGNED)), 0) + 1 AS nextNumber FROM Suppliers"
  );
  const nextNumber = Number(rows[0].nextNumber);
  if (nextNumber > 999) throw httpError(409, "No SupplierID values are available.");
  return `S${String(nextNumber).padStart(3, "0")}`;
}

async function nextEvaluationId(executor = pool) {
  // Evaluation IDs follow the existing E001 format.
  const [rows] = await executor.execute(
    "SELECT COALESCE(MAX(CAST(SUBSTRING(EvaluationID, 2) AS UNSIGNED)), 0) + 1 AS nextNumber FROM SupplierEvaluation"
  );
  const nextNumber = Number(rows[0].nextNumber);
  if (nextNumber > 999) throw httpError(409, "No EvaluationID values are available.");
  return `E${String(nextNumber).padStart(3, "0")}`;
}

const supplierColumns = `
  s.SupplierID, s.SupplierName, s.ContactPerson, s.Phone, s.Email, s.Address, s.Status,
  AVG((e.QualityRating + e.DeliverySpeedRating) / 2.0) AS unroundedAverageRating,
  ROUND(AVG((e.QualityRating + e.DeliverySpeedRating) / 2.0), 1) AS averageRating,
  COUNT(e.EvaluationID) AS evaluationCount,
  (SELECT COUNT(*) FROM goods linkedGoods WHERE linkedGoods.supplier_id = s.SupplierID) AS linkedGoodsCount`;

const supplierGroupBy = `
  s.SupplierID, s.SupplierName, s.ContactPerson, s.Phone, s.Email, s.Address, s.Status`;

async function findSupplier(id, executor = pool) {
  const [rows] = await executor.execute(
    `SELECT ${supplierColumns}
       FROM Suppliers s
       LEFT JOIN SupplierEvaluation e ON e.SupplierID = s.SupplierID
      WHERE s.SupplierID = ?
      GROUP BY ${supplierGroupBy}`,
    [id]
  );
  return rows[0];
}

function supplierInput(body, current = {}) {
  return {
    supplierName: String(readField(body, "SupplierName") ?? current.SupplierName ?? "").trim(),
    contactPerson: String(readField(body, "ContactPerson") ?? current.ContactPerson ?? "").trim(),
    phone: String(readField(body, "Phone") ?? current.Phone ?? "").trim(),
    email: String(readField(body, "Email") ?? current.Email ?? "").trim(),
    address: String(readField(body, "Address") ?? current.Address ?? "").trim(),
    status: String(readField(body, "Status") ?? current.Status ?? "Active").trim()
  };
}

function validateSupplierInput(input) {
  if (!input.supplierName || !input.contactPerson || !input.phone || !input.email || !input.address) {
    throw httpError(400, "SupplierName, ContactPerson, Phone, Email, and Address are required.");
  }
  if (!PHONE_PATTERN.test(input.phone)) throw httpError(400, "Enter a valid phone number.");
  if (!EMAIL_PATTERN.test(input.email)) throw httpError(400, "Enter a valid email address.");
  if (!["Active", "Inactive"].includes(input.status)) throw httpError(400, "Status must be Active or Inactive.");
}

async function ensureUniqueName(supplierName, supplierId = null, executor = pool) {
  // Supplier names must be unique regardless of case.
  const params = [supplierName];
  let sql = "SELECT SupplierID FROM Suppliers WHERE LOWER(SupplierName) = LOWER(?)";
  if (supplierId) {
    sql += " AND SupplierID <> ?";
    params.push(supplierId);
  }
  sql += " LIMIT 1";
  const [rows] = await executor.execute(sql, params);
  if (rows.length) throw httpError(409, "Supplier name is already in use.");
}

async function getEvaluationHistory(supplierId, executor = pool) {
  const [rows] = await executor.execute(
    `SELECT e.EvaluationID, e.SupplierID, e.TransactionID, e.UserID,
            e.QualityRating, e.DeliverySpeedRating, e.EvaluationDate, u.Username
       FROM SupplierEvaluation e
       JOIN Users u ON u.UserID = e.UserID
      WHERE e.SupplierID = ?
      ORDER BY e.EvaluationDate DESC, e.EvaluationID DESC`,
    [supplierId]
  );
  return rows.map(evaluationFromRow);
}

async function getSupplyOrders(supplierId, executor = pool) {
  const [rows] = await executor.execute(
    `SELECT st.transaction_id AS TransactionID, st.goods_id AS GoodsID, g.name AS GoodsName, st.qty AS Quantity, st.created_at AS TransactionDate,
            CASE WHEN e.TransactionID IS NULL THEN 0 ELSE 1 END AS evaluated,
            e.EvaluationID
       FROM stock_transaction st
       JOIN goods g ON g.goods_id = st.goods_id
       LEFT JOIN SupplierEvaluation e ON e.TransactionID = st.transaction_id
      WHERE st.supplier_id = ? AND st.transaction_type = 'Stock-in'
      ORDER BY st.created_at DESC, st.transaction_id DESC`,
    [supplierId]
  );
  return rows.map((row) => ({
    id: row.TransactionID,
    goodsId: row.GoodsID,
    goods: row.GoodsName,
    quantity: Number(row.Quantity),
    date: formatDate(row.TransactionDate),
    evaluated: Boolean(row.evaluated),
    evaluationId: row.EvaluationID || null
  }));
}

exports.getSuppliers = async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT ${supplierColumns}
         FROM Suppliers s
         LEFT JOIN SupplierEvaluation e ON e.SupplierID = s.SupplierID
        GROUP BY ${supplierGroupBy}
        ORDER BY CAST(SUBSTRING(s.SupplierID, 2) AS UNSIGNED)`
    );
    return res.json({ data: rows.map(supplierFromRow) });
  } catch (err) {
    return next(err);
  }
};

exports.getSupplierById = async (req, res, next) => {
  try {
    const row = await findSupplier(req.params.id);
    if (!row) return res.status(404).json({ error: "Supplier not found." });
    const supplier = supplierFromRow(row);
    supplier.orders = await getSupplyOrders(req.params.id);
    supplier.evaluations = await getEvaluationHistory(req.params.id);
    return res.json({ data: supplier });
  } catch (err) {
    return next(err);
  }
};

exports.createSupplier = async (req, res, next) => {
  try {
    const input = supplierInput(req.body);
    validateSupplierInput(input);
    await ensureUniqueName(input.supplierName);
    const supplierId = await nextSupplierId();

    await pool.execute(
      `INSERT INTO Suppliers
       (SupplierID, SupplierName, ContactPerson, Phone, Email, Address, Status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [supplierId, input.supplierName, input.contactPerson, input.phone, input.email, input.address, input.status]
    );

    const row = await findSupplier(supplierId);
    return res.status(201).json({ data: supplierFromRow(row), message: "Supplier added." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return next(httpError(409, "Supplier name is already in use."));
    return next(err);
  }
};

exports.updateSupplier = async (req, res, next) => {
  try {
    const existing = await findSupplier(req.params.id);
    if (!existing) return res.status(404).json({ error: "Supplier not found." });
    const input = supplierInput(req.body, existing);
    validateSupplierInput(input);
    await ensureUniqueName(input.supplierName, req.params.id);

    if (input.status === "Inactive" && existing.Status !== "Inactive") {
      // Keep suppliers with assigned goods active.
      const [linkedRows] = await pool.execute(
        "SELECT COUNT(*) AS linkedGoodsCount FROM goods WHERE supplier_id = ?",
        [req.params.id]
      );
      if (Number(linkedRows[0].linkedGoodsCount) > 0) {
        return res.status(400).json({ error: "Cannot deactivate supplier with linked goods." });
      }
    }

    await pool.execute(
      `UPDATE Suppliers
          SET SupplierName = ?, ContactPerson = ?, Phone = ?, Email = ?, Address = ?, Status = ?
        WHERE SupplierID = ?`,
      [input.supplierName, input.contactPerson, input.phone, input.email, input.address, input.status, req.params.id]
    );

    const row = await findSupplier(req.params.id);
    return res.json({ data: supplierFromRow(row), message: "Supplier updated." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return next(httpError(409, "Supplier name is already in use."));
    return next(err);
  }
};

exports.deactivateSupplier = async (req, res, next) => {
  try {
    const existing = await findSupplier(req.params.id);
    if (!existing) return res.status(404).json({ error: "Supplier not found." });

    // Keep suppliers with assigned goods active.
    const [rows] = await pool.execute(
      "SELECT COUNT(*) AS linkedGoodsCount FROM goods WHERE supplier_id = ?",
      [req.params.id]
    );
    if (Number(rows[0].linkedGoodsCount) > 0) {
      return res.status(400).json({ error: "Cannot deactivate supplier with linked goods." });
    }

    await pool.execute("UPDATE Suppliers SET Status = 'Inactive' WHERE SupplierID = ?", [req.params.id]);
    const row = await findSupplier(req.params.id);
    return res.json({ data: supplierFromRow(row), message: "Supplier deactivated." });
  } catch (err) {
    return next(err);
  }
};

exports.getEvaluations = async (req, res, next) => {
  try {
    const row = await findSupplier(req.params.id);
    if (!row) return res.status(404).json({ error: "Supplier not found." });
    return res.json({
      data: {
        supplier: supplierFromRow(row),
        evaluations: await getEvaluationHistory(req.params.id)
      }
    });
  } catch (err) {
    return next(err);
  }
};

exports.addEvaluation = async (req, res, next) => {
  let connection;
  try {
    const transactionId = String(readField(req.body, "TransactionID") ?? "").trim();
    const qualityRaw = readField(req.body, "QualityRating");
    const deliveryRaw = readField(req.body, "DeliverySpeedRating");
    const qualityRating = typeof qualityRaw === "number" && Number.isInteger(qualityRaw) ? qualityRaw : NaN;
    const deliverySpeedRating = typeof deliveryRaw === "number" && Number.isInteger(deliveryRaw) ? deliveryRaw : NaN;

    if (!transactionId) return res.status(400).json({ error: "Transaction ID is required." });
    if (!Number.isInteger(qualityRating) || qualityRating < 1 || qualityRating > 5) {
      return res.status(400).json({ error: "Quality rating must be a whole number from 1 to 5." });
    }
    if (!Number.isInteger(deliverySpeedRating) || deliverySpeedRating < 1 || deliverySpeedRating > 5) {
      return res.status(400).json({ error: "Delivery speed rating must be a whole number from 1 to 5." });
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();
    await connection.execute("SELECT next_number FROM id_sequence WHERE entity='goods' FOR UPDATE");

    const [supplierRows] = await connection.execute(
      "SELECT SupplierID FROM Suppliers WHERE SupplierID = ? LIMIT 1",
      [req.params.id]
    );
    if (!supplierRows.length) {
      await connection.rollback();
      return res.status(404).json({ error: "Supplier not found." });
    }

    // Only completed Stock-in orders for this supplier can be rated.
    const [orderRows] = await connection.execute(
      `SELECT st.transaction_id AS TransactionID
         FROM stock_transaction st
         JOIN goods g ON g.goods_id = st.goods_id
        WHERE st.transaction_id = ?
          AND st.transaction_type = 'Stock-in'
          AND st.supplier_id = ?
        LIMIT 1`,
      [transactionId, req.params.id]
    );
    if (!orderRows.length) {
      await connection.rollback();
      return res.status(400).json({ error: "Only completed Stock-in orders for this supplier can be rated." });
    }

    const [existingRows] = await connection.execute(
      "SELECT EvaluationID FROM SupplierEvaluation WHERE TransactionID = ? LIMIT 1",
      [transactionId]
    );
    // A supply order can be rated only once.
    if (existingRows.length) {
      await connection.rollback();
      return res.status(409).json({ error: "This supply order has already been rated." });
    }

    const evaluationId = await nextEvaluationId(connection);
    await connection.execute(
      `INSERT INTO SupplierEvaluation
       (EvaluationID, SupplierID, TransactionID, UserID, QualityRating, DeliverySpeedRating)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [evaluationId, req.params.id, transactionId, req.session.user.id, qualityRating, deliverySpeedRating]
    );

    // Recalculate the mean; scores below 2.0 trigger a warning.
    const [averageRows] = await connection.execute(
      `SELECT AVG((QualityRating + DeliverySpeedRating) / 2.0) AS unroundedAverageRating,
              ROUND(AVG((QualityRating + DeliverySpeedRating) / 2.0), 1) AS averageRating
         FROM SupplierEvaluation
        WHERE SupplierID = ?`,
      [req.params.id]
    );
    const averageRating = Number(averageRows[0].averageRating);
    const lowRatingWarning = Number(averageRows[0].unroundedAverageRating) < 2.0;
    await connection.commit();

    const [evaluationRows] = await pool.execute(
      `SELECT e.EvaluationID, e.SupplierID, e.TransactionID, e.UserID,
              e.QualityRating, e.DeliverySpeedRating, e.EvaluationDate, u.Username
         FROM SupplierEvaluation e
         JOIN Users u ON u.UserID = e.UserID
        WHERE e.EvaluationID = ?`,
      [evaluationId]
    );

    return res.status(201).json({
      evaluation: evaluationFromRow(evaluationRows[0]),
      averageRating,
      lowRatingWarning
    });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); } catch {}
    }
    if (err.code === "ER_DUP_ENTRY") return next(httpError(409, "This supply order has already been rated."));
    return next(err);
  } finally {
    if (connection) connection.release();
  }
};
