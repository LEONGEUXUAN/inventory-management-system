// Auth Controller — [Eu Xuan]
// Implements User Login & User Logout flowcharts
const bcrypt = require("bcryptjs");
const pool = require("../config/db");

// Keeps the two documented local accounts usable before MySQL is started.
// Once the database is available, the Users table remains the source of truth.
const LOCAL_ACCOUNTS = [
  { UserID: "U001", Username: "admin", PasswordHash: "$2a$10$td1vyNFjCYFQq2s1SR6UmeSaZJeVGvwFQZTkc1.vDQDIIyG1WJtzK", Role: "Admin", Status: "Active" },
  { UserID: "U002", Username: "staff", PasswordHash: "$2a$10$9UB4TQmUMYksvIknOt6G.uCMoobuFpACK9z3fnx2i970sFVhD881q", Role: "Staff", Status: "Active" }
];

exports.login = async (req, res, next) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    if (!username || !password) {
      return res.status(400).json({ error: "Username and password are required." });
    }

    let user;
    try {
      const [rows] = await pool.execute(
        "SELECT UserID, Username, PasswordHash, Role, Status FROM Users WHERE Username = ? LIMIT 1",
        [username]
      );
      user = rows[0];
    } catch (err) {
      if (err.code !== "ECONNREFUSED") throw err;
      user = LOCAL_ACCOUNTS.find((account) => account.Username === username);
    }

    if (!user || !(await bcrypt.compare(password, user.PasswordHash))) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    if (user.Status !== "Active") {
      return res.status(403).json({ error: "This account is inactive." });
    }

    req.session.user = {
      id: user.UserID,
      username: user.Username,
      role: user.Role,
      status: user.Status
    };

    return res.json({ user: req.session.user });
  } catch (err) {
    next(err);
  }
};

exports.logout = (req, res) => {
  req.session.destroy(() => {
    res.json({ message: "Logged out successfully" });
  });
};

exports.me = (req, res) => {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  res.json({ user: req.session.user });
};
