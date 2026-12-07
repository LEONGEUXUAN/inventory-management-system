// Auth Controller — [Eu Xuan]
// Implements User Login & User Logout flowcharts.
const bcrypt = require("bcryptjs");
const pool = require("../config/db");

function sessionUserFromRow(user) {
  return {
    id: user.UserID,
    username: user.Username,
    role: user.Role,
    status: user.Status
  };
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((err) => (err ? reject(err) : resolve()));
  });
}

exports.login = async (req, res, next) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    if (!username || !password) {
      return res.status(400).json({ error: "Username and password are required." });
    }

    const [rows] = await pool.execute(
      "SELECT UserID, Username, PasswordHash, Role, Status FROM Users WHERE Username = ? LIMIT 1",
      [username]
    );
    const user = rows[0];

    if (!user || !(await bcrypt.compare(password, user.PasswordHash))) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    if (user.Status !== "Active") {
      return res.status(403).json({ error: "This account is inactive." });
    }

    await regenerateSession(req);
    req.session.user = sessionUserFromRow(user);
    await saveSession(req);

    return res.json({ user: req.session.user });
  } catch (err) {
    return next(err);
  }
};

exports.logout = (req, res, next) => {
  if (!req.session) {
    res.clearCookie("connect.sid", { path: "/" });
    return res.json({ message: "Logged out successfully" });
  }

  req.session.destroy((err) => {
    res.clearCookie("connect.sid", { path: "/" });
    if (err) return next(err);
    return res.json({ message: "Logged out successfully" });
  });
};

exports.me = (req, res) => {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  return res.json({ user: req.session.user });
};
