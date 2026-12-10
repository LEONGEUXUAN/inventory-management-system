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
  // User IDs follow the existing U001 format.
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
            (SELECT COUNT(*) FROM stock_transaction modern WHERE modern.recorded_by = u.UserID) AS transactionCount
       FROM Users u
      WHERE u.UserID = ?`,
    [id]
  );
  return rows[0];
}

async function listUsers(executor = pool, id = null) {
  const where = id ? "WHERE u.UserID = ?" : "";
  const params = id ? [id] : [];
  const [rows] = await executor.execute(
    `SELECT u.UserID, u.Username, u.Role, u.Status,
            (SELECT COUNT(*) FROM stock_transaction modern WHERE modern.recorded_by = u.UserID) AS transactionCount
       FROM Users u
       ${where}
      ORDER BY CAST(SUBSTRING(u.UserID, 2) AS UNSIGNED)`,
    params
  );
  return rows;
}

async function countUserTransactions(id, executor = pool) {
  const [rows] = await executor.execute(
    `SELECT
       (SELECT COUNT(*) FROM stock_transaction WHERE recorded_by = ?) AS transactionCount`,
    [id]
  );
  return Number(rows[0].transactionCount || 0);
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
      return res.status(403).json({ error: "Staff can only view their own profile." });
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
    if (password.length < 8 || Buffer.byteLength(password)>72) return res.status(400).json({ error: "Password must be at least 8 characters and at most 72 UTF-8 bytes." });
    if (!["Staff", "Manager"].includes(role)) return res.status(400).json({ error: "Role must be Staff or Manager." });
    if (!["Active", "Inactive"].includes(status)) return res.status(400).json({ error: "Status must be Active or Inactive." });

    const [duplicates] = await pool.execute(
      "SELECT UserID FROM Users WHERE LOWER(Username) = LOWER(?) LIMIT 1",
      [username]
    );
    if (duplicates.length) return res.status(409).json({ error: "Username already taken." });

    const userId = await nextUserId();
    const passwordHash = await bcrypt.hash(password, 10);
    await pool.execute(
      "INSERT INTO Users (UserID, Username, PasswordHash, Role, Status) VALUES (?, ?, ?, ?, ?)",
      [userId, username, passwordHash, role, status]
    );

    const row = await findUser(userId);
    return res.status(201).json({ data: userFromRow(row), message: "User added." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return next(httpError(409, "Username already taken."));
    return next(err);
  }
};

exports.updateUser = async (req, res, next) => {
  try {
    const actor = req.session.user;
    const id = req.params.id;
    const existing = await findUser(id);
    if (!existing) return res.status(404).json({ error: "User not found." });

    // Self-service profiles cannot change identity or access fields.
    const restrictedFields = ["UserID", "userid", "userId", "id", "Role", "role", "Status", "status"];
    if (existing.Role === "Admin") {
      if (actor.role !== "Admin" || actor.id !== id) {
        return res.status(403).json({ error: "Only the Admin can update their own profile." });
      }
      if (hasField(req.body, restrictedFields)) {
        return res.status(400).json({ error: "Admins can change only username and password." });
      }
    }
    if (actor.role !== "Admin") {
      if (actor.id !== id) return res.status(403).json({ error: "Staff can only update their own profile." });
      if (hasField(req.body, restrictedFields)) {
        return res.status(400).json({ error: "Staff can change only username and password." });
      }
    } else if (hasField(req.body, ["UserID", "userid", "userId", "id"])) {
      return res.status(400).json({ error: "User ID cannot be changed." });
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
    if (!["Admin", "Manager", "Staff"].includes(role) || (role === "Admin" && existing.Role !== "Admin")) return res.status(400).json({ error: "The system Admin is protected." });
    if (existing.Role === "Admin" && (role !== "Admin" || status !== "Active")) return res.status(403).json({error:"The system Admin is protected."});
    if (!["Active", "Inactive"].includes(status)) return res.status(400).json({ error: "Status must be Active or Inactive." });
    if (id === actor.id && status !== existing.Status) {
      return res.status(400).json({
        error: status === "Inactive" ? "Cannot deactivate your own account." : "You cannot change your own account status."
      });
    }
    if (passwordValue !== undefined && String(passwordValue) !== "" && (String(passwordValue).length < 8 || Buffer.byteLength(String(passwordValue))>72)) {
      return res.status(400).json({ error: "Password must be at least 8 characters and at most 72 UTF-8 bytes." });
    }

    const [duplicates] = await pool.execute(
      "SELECT UserID FROM Users WHERE LOWER(Username) = LOWER(?) AND UserID <> ? LIMIT 1",
      [username, id]
    );
    if (duplicates.length) return res.status(409).json({ error: "Username already taken." });

    if (status === "Inactive" && existing.Status !== "Inactive") {
      // Retain accounts referenced by stock history.
      if (await countUserTransactions(id) > 0) {
        return res.status(400).json({ error: "Cannot deactivate user with existing stock transactions." });
      }
    }

    const updates = ["Username = ?"];
    const values = [username];
    if (actor.role === "Admin" && existing.Role !== "Admin") {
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
    return res.json({ data: userFromRow(row), message: "User updated." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return next(httpError(409, "Username already taken."));
    return next(err);
  }
};

exports.deactivateUser = async (req, res, next) => {
  try {
    const id = req.params.id;
    const existing = await findUser(id);
    if (!existing) return res.status(404).json({ error: "User not found." });
    // Prevent the current administrator from locking themselves out.
    if (existing.Role === "Admin") return res.status(403).json({error:"The Admin account cannot be deactivated."});
    if (id === req.session.user.id) return res.status(400).json({ error: "Cannot deactivate your own account." });

    // Retain accounts referenced by stock history.
    if (await countUserTransactions(id) > 0) {
      return res.status(400).json({ error: "Cannot deactivate user with existing stock transactions." });
    }

    await pool.execute("UPDATE Users SET Status = 'Inactive' WHERE UserID = ?", [id]);
    const updated = await findUser(id);
    return res.json({ data: userFromRow(updated), message: "User deactivated." });
  } catch (err) {
    return next(err);
  }
};
