const bcrypt = require("bcryptjs");
const pool = require("../config/db");

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function readField(body, name) {
  const lowerName = name.charAt(0).toLowerCase() + name.slice(1);
  return body[name] !== undefined ? body[name] : body[lowerName];
}

function hasField(body, names) {
  return names.some((name) => Object.prototype.hasOwnProperty.call(body, name));
}

function userFromRow(row) {
  return {
    id: row.UserID,
    username: row.Username,
    role: row.Role,
    status: row.Status,
    transactionCount: Number(row.transactionCount || 0)
  };
}

async function nextUserId(executor = pool) {
  const [rows] = await executor.execute(
    "SELECT COALESCE(MAX(CAST(SUBSTRING(UserID, 2) AS UNSIGNED)), 0) + 1 AS nextNumber FROM Users"
  );
  const nextNumber = Number(rows[0].nextNumber);
  if (nextNumber > 999) throw httpError(409, "No UserID values are available.");
  return `U${String(nextNumber).padStart(3, "0")}`;
}

async function findUser(id, executor = pool) {
  const [rows] = await executor.execute(
    `SELECT u.UserID, u.Username, u.Role, u.Status,
            COUNT(st.TransactionID) AS transactionCount
       FROM Users u
       LEFT JOIN StockTransaction st ON st.UserID = u.UserID
      WHERE u.UserID = ?
      GROUP BY u.UserID, u.Username, u.Role, u.Status`,
    [id]
  );
  return rows[0];
}

async function listUsers(executor = pool, id = null) {
  const where = id ? "WHERE u.UserID = ?" : "";
  const params = id ? [id] : [];
  const [rows] = await executor.execute(
    `SELECT u.UserID, u.Username, u.Role, u.Status,
            COUNT(st.TransactionID) AS transactionCount
       FROM Users u
       LEFT JOIN StockTransaction st ON st.UserID = u.UserID
       ${where}
      GROUP BY u.UserID, u.Username, u.Role, u.Status
      ORDER BY CAST(SUBSTRING(u.UserID, 2) AS UNSIGNED)`,
    params
  );
  return rows;
}

exports.getUsers = async (req, res, next) => {
  try {
    const actor = req.session.user;
    const rows = actor.role === "Admin"
      ? await listUsers()
      : await listUsers(pool, actor.id);
    return res.json({ data: rows.map(userFromRow) });
  } catch (err) {
    return next(err);
  }
};

exports.getUserById = async (req, res, next) => {
  try {
    const actor = req.session.user;
    if (actor.role !== "Admin" && actor.id !== req.params.id) {
      return res.status(403).json({ error: "Staff may only view their own profile." });
    }

    const row = await findUser(req.params.id);
    if (!row) return res.status(404).json({ error: "User not found." });
    return res.json({ data: userFromRow(row) });
  } catch (err) {
    return next(err);
  }
};

exports.createUser = async (req, res, next) => {
  try {
    const username = String(readField(req.body, "Username") ?? "").trim();
    const password = String(readField(req.body, "Password") ?? "");
    const role = String(readField(req.body, "Role") ?? "").trim();
    const status = String(readField(req.body, "Status") ?? "").trim();

    if (!username || !password || !role || !status) {
      return res.status(400).json({ error: "Username, password, role, and status are required." });
    }
    if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
    if (!["Admin", "Staff"].includes(role)) return res.status(400).json({ error: "Role must be Admin or Staff." });
    if (!["Active", "Inactive"].includes(status)) return res.status(400).json({ error: "Status must be Active or Inactive." });

    const [duplicates] = await pool.execute(
      "SELECT UserID FROM Users WHERE LOWER(Username) = LOWER(?) LIMIT 1",
      [username]
    );
    if (duplicates.length) return res.status(409).json({ error: "Username already exists." });

    const userId = await nextUserId();
    const passwordHash = await bcrypt.hash(password, 10);
    await pool.execute(
      "INSERT INTO Users (UserID, Username, PasswordHash, Role, Status) VALUES (?, ?, ?, ?, ?)",
      [userId, username, passwordHash, role, status]
    );

    const row = await findUser(userId);
    return res.status(201).json({ data: userFromRow(row), message: "User created successfully." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return next(httpError(409, "Username already exists."));
    return next(err);
  }
};

exports.updateUser = async (req, res, next) => {
  try {
    const actor = req.session.user;
    const id = req.params.id;
    const existing = await findUser(id);
    if (!existing) return res.status(404).json({ error: "User not found." });

    const restrictedFields = ["UserID", "userid", "userId", "id", "Role", "role", "Status", "status"];
    if (actor.role === "Staff") {
      if (actor.id !== id) return res.status(403).json({ error: "Staff may only update their own profile." });
      if (hasField(req.body, restrictedFields)) {
        return res.status(400).json({ error: "Staff may only update Username and Password." });
      }
    } else if (hasField(req.body, ["UserID", "userid", "userId", "id"])) {
      return res.status(400).json({ error: "UserID cannot be changed." });
    }

    const username = String(readField(req.body, "Username") ?? existing.Username).trim();
    const role = actor.role === "Admin"
      ? String(readField(req.body, "Role") ?? existing.Role).trim()
      : existing.Role;
    const status = actor.role === "Admin"
      ? String(readField(req.body, "Status") ?? existing.Status).trim()
      : existing.Status;
    const passwordValue = readField(req.body, "Password");

    if (!username) return res.status(400).json({ error: "Username is required." });
    if (!["Admin", "Staff"].includes(role)) return res.status(400).json({ error: "Role must be Admin or Staff." });
    if (!["Active", "Inactive"].includes(status)) return res.status(400).json({ error: "Status must be Active or Inactive." });
    if (id === actor.id && status === "Inactive") {
      return res.status(400).json({ error: "Cannot deactivate your own account." });
    }
    if (passwordValue !== undefined && String(passwordValue) !== "" && String(passwordValue).length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const [duplicates] = await pool.execute(
      "SELECT UserID FROM Users WHERE LOWER(Username) = LOWER(?) AND UserID <> ? LIMIT 1",
      [username, id]
    );
    if (duplicates.length) return res.status(409).json({ error: "Username already exists." });

    if (status === "Inactive" && existing.Status !== "Inactive") {
      const [transactionRows] = await pool.execute(
        "SELECT COUNT(*) AS transactionCount FROM StockTransaction WHERE UserID = ?",
        [id]
      );
      if (Number(transactionRows[0].transactionCount) > 0) {
        return res.status(400).json({ error: "Cannot deactivate user with existing stock transactions." });
      }
    }

    const updates = ["Username = ?"];
    const values = [username];
    if (actor.role === "Admin") {
      updates.push("Role = ?", "Status = ?");
      values.push(role, status);
    }
    if (passwordValue !== undefined && String(passwordValue) !== "") {
      updates.push("PasswordHash = ?");
      values.push(await bcrypt.hash(String(passwordValue), 10));
    }
    values.push(id);

    await pool.execute(`UPDATE Users SET ${updates.join(", ")} WHERE UserID = ?`, values);
    const row = await findUser(id);
    if (id === actor.id) {
      req.session.user = {
        id: row.UserID,
        username: row.Username,
        role: row.Role,
        status: row.Status
      };
    }
    return res.json({ data: userFromRow(row), message: "User updated successfully." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return next(httpError(409, "Username already exists."));
    return next(err);
  }
};

exports.deactivateUser = async (req, res, next) => {
  try {
    const id = req.params.id;
    const existing = await findUser(id);
    if (!existing) return res.status(404).json({ error: "User not found." });
    if (id === req.session.user.id) return res.status(400).json({ error: "Cannot deactivate your own account." });

    const [rows] = await pool.execute(
      "SELECT COUNT(*) AS transactionCount FROM StockTransaction WHERE UserID = ?",
      [id]
    );
    if (Number(rows[0].transactionCount) > 0) {
      return res.status(400).json({ error: "Cannot deactivate user with existing stock transactions." });
    }

    await pool.execute("UPDATE Users SET Status = 'Inactive' WHERE UserID = ?", [id]);
    const updated = await findUser(id);
    return res.json({ data: userFromRow(updated), message: "User deactivated successfully." });
  } catch (err) {
    return next(err);
  }
};
