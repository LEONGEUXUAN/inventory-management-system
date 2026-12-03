const pool = require('../config/db');
const roles = ['Admin', 'Manager', 'Staff'];
const publicFields = 'UserID, Username, Role, Status';

// Re-read the account for every protected request. An old session cannot keep
// manager privileges after demotion, or access after deactivation.
async function requireAuth(req, res, next) {
  const id = req.session?.user?.UserID;
  if (!id) return res.status(401).json({error:'Please sign in.'});
  try {
    const [rows] = await pool.execute(`SELECT ${publicFields} FROM Users WHERE UserID = ?`, [id]);
    const user = rows[0];
    if (!user || user.Status !== 'Active' || !roles.includes(user.Role)) {
      return req.session.destroy(() => res.status(401).json({error:'Account is inactive or no longer available.'}));
    }
    req.user = user;
    req.session.user = user;
    next();
  } catch (err) { next(err); }
}
function authorize(...allowed) {
  return (req, res, next) => requireAuth(req, res, () => {
    if (!allowed.includes(req.user.Role)) return res.status(403).json({error:'Insufficient permissions.'});
    next();
  });
}
const requireAdmin = authorize('Admin');
const requireManager = authorize('Admin', 'Manager');
module.exports = {requireAuth, requireAdmin, requireManager, publicFields};
