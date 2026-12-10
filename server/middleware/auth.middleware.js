const pool = require("../config/db");

function sessionUserFromRow(user) {
  return {
    id: user.UserID,
    username: user.Username,
    role: user.Role,
    status: user.Status
  };
}

function destroySession(req, res, next, status, message) {
  if (!req.session) {
    res.clearCookie("connect.sid", { path: "/" });
    return res.status(status).json({ error: message });
  }

  req.session.destroy((err) => {
    res.clearCookie("connect.sid", { path: "/" });
    if (err) return next(err);
    return res.status(status).json({ error: message });
  });
}

async function refreshActiveSession(req) {
  if (!req.session || !req.session.user || !req.session.user.id) return null;

  // Reload role and active status so stale sessions lose access promptly.
  const [rows] = await pool.execute(
    "SELECT UserID, Username, Role, Status FROM Users WHERE UserID = ? LIMIT 1",
    [req.session.user.id]
  );
  const user = rows[0];
  if (!user || user.Status !== "Active") return null;

  req.user = user;
  req.session.user = sessionUserFromRow(user);
  return req.session.user;
}

async function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: "Unauthorized. Please log in." });
  }

  try {
    const user = await refreshActiveSession(req);
    if (!user) return destroySession(req, res, next, 401, "Your account is no longer active.");
    return next();
  } catch (err) {
    err.status = err.status || 503;
    return next(err);
  }
}

async function requireAdmin(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: "Unauthorized. Please log in." });
  }

  try {
    const user = await refreshActiveSession(req);
    if (!user) return destroySession(req, res, next, 401, "Your account is no longer active.");
    if (user.role !== "Admin") {
      return res.status(403).json({ error: "Access denied. Admin privileges required." });
    }
    return next();
  } catch (err) {
    err.status = err.status || 503;
    return next(err);
  }
}

function requireManager(req, res, next) {
  return requireAuth(req, res, () => {
    if (!["Admin", "Manager"].includes(req.session.user.role)) return res.status(403).json({error: "Manager or Admin permission required."});
    next();
  });
}
module.exports = { requireAuth, requireAdmin, requireManager };
