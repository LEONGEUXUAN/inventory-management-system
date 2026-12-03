const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const {publicFields} = require('../middleware/auth.middleware');

// Basic local rate limit; session cookies are regenerated after authentication.
const attempts = new Map();
const WINDOW = 60_000;
exports.login = async (req, res, next) => {
  try {
    const {username, password} = req.body || {};
    if (typeof username !== 'string' || username.trim().length < 1 || username.length > 50 ||
        typeof password !== 'string' || !password.length || Buffer.byteLength(password) > 72) {
      return res.status(400).json({error:'Enter a valid username and password.'});
    }
    const now = Date.now();
    for (const [key, v] of attempts) if (v.until <= now) attempts.delete(key);
    const key = req.ip;
    const record = attempts.get(key) || {count:0,until:now+WINDOW};
    if (record.count >= 10) return res.status(429).json({error:'Too many attempts. Try again in one minute.'});
    record.count++; attempts.set(key,record);
    const [rows] = await pool.execute(`SELECT ${publicFields}, PasswordHash FROM Users WHERE Username = ?`, [username.trim()]);
    const user = rows[0];
    if (!user || user.Status !== 'Active' || !['Admin','Manager','Staff'].includes(user.Role) ||
        !await bcrypt.compare(password, user.PasswordHash)) {
      return res.status(401).json({error:'Incorrect username or password, or account inactive.'});
    }
    attempts.delete(key);
    delete user.PasswordHash;
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.user = user;
      req.session.save(err => err ? next(err) : res.json({user}));
    });
  } catch (err) { next(err); }
};
exports.logout = (req,res,next) => req.session.destroy(err => {
  if (err) return next(err);
  res.clearCookie('connect.sid', {path:'/'});
  res.json({message:'Logged out successfully'});
});
exports.me = (req,res) => res.json({user:req.user});
