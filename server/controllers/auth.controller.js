// Auth Controller — [Eu Xuan]
// Implements User Login & User Logout flowcharts

exports.login = async (req, res, next) => {
  try {
    // TODO: Validate username & passwordHash, check Status === 'Active', create req.session.user
    res.status(501).json({ message: "Login endpoint not yet implemented" });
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
