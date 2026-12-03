const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const {publicFields} = require('../middleware/auth.middleware');
const validUsername = s => typeof s === 'string' && /^[a-zA-Z0-9_.-]{3,50}$/.test(s);
const validPassword = s => typeof s === 'string' && s.length >= 8 && Buffer.byteLength(s) <= 72;
const error = (res,status,message) => res.status(status).json({error:message});
exports.getUsers = async (req,res,next) => {
  try {
    const [rows] = req.user.Role === 'Admin'
      ? await pool.execute(`SELECT ${publicFields} FROM Users ORDER BY UserID`)
      : await pool.execute(`SELECT ${publicFields} FROM Users WHERE UserID=?`,[req.user.UserID]);
    res.json({data:rows});
  } catch(e) {next(e);}
};
exports.createUser = async (req,res,next) => {
  try {
    const {username,password} = req.body || {};
    if (!validUsername(username) || !validPassword(password)) return error(res,400,'Username: 3–50 letters, digits, dots, underscores or hyphens. Password: 8+ characters, at most 72 UTF-8 bytes.');
    // New accounts are always Staff; role cannot be provided at creation.
    if (req.body.role !== undefined || req.body.Role !== undefined) return error(res,400,'New accounts must be Staff. Assign Manager separately.');
    const hash = await bcrypt.hash(password,12);
    const [rows] = await pool.execute('SELECT UserID FROM Users');
    const used = new Set(rows.map(x=>x.UserID));
    for (let i=1;i<=999;i++) {
      const id='U'+String(i).padStart(3,'0');
      if (used.has(id)) continue;
      try {
        await pool.execute("INSERT INTO Users (UserID,Username,PasswordHash,Role,Status) VALUES (?,?,?,'Staff','Active')",[id,username,hash]);
        return res.status(201).json({user:{UserID:id,Username:username,Role:'Staff',Status:'Active'}});
      } catch(e) {
        if (e.code !== 'ER_DUP_ENTRY') throw e;
        const [same] = await pool.execute('SELECT UserID FROM Users WHERE Username=?',[username]);
        if (same.length) return error(res,409,'Username already exists.');
      }
    }
    return error(res,409,'No available user IDs.');
  } catch(e) {next(e);}
};
exports.updateUser = async (req,res,next) => {
  try {
    const id=req.params.id;
    const {username,password,role,status} = req.body || {};
    if (!req.body || Object.keys(req.body).some(k=>!['username','password','role','status'].includes(k))) return error(res,400,'Unsupported account field.');
    const [rows]=await pool.execute(`SELECT ${publicFields} FROM Users WHERE UserID=?`,[id]);
    const target=rows[0];
    if (!target) return error(res,404,'User not found.');
    if (target.Role === 'Admin') return error(res,403,'Admin account is protected. Use the local setup tool to change its password.');
    if (role === 'Manager' && (status || target.Status) !== 'Active') return error(res,400,'Activate this account before promoting it.');
    if (role !== undefined && !['Staff','Manager'].includes(role)) return error(res,400,'Role must be Staff or Manager.');
    if (status !== undefined && !['Active','Inactive'].includes(status)) return error(res,400,'Invalid status.');
    if (username !== undefined && !validUsername(username)) return error(res,400,'Invalid username.');
    if (password !== undefined && !validPassword(password)) return error(res,400,'Invalid password length.');
    const fields=[],values=[];
    if (username !== undefined) {fields.push('Username=?');values.push(username);}
    if (password !== undefined) {fields.push('PasswordHash=?');values.push(await bcrypt.hash(password,12));}
    if (role !== undefined) {fields.push('Role=?');values.push(role);}
    if (status !== undefined) {fields.push('Status=?');values.push(status);}
    if (!fields.length) return error(res,400,'No changes provided.');
    // Preserve teammate's rule: a user with stock transactions cannot be deactivated.
    const condition = status === 'Inactive' ? ' AND NOT EXISTS (SELECT 1 FROM StockTransaction t WHERE t.UserID=Users.UserID)' : '';
    const [result]=await pool.execute(`UPDATE Users SET ${fields.join(', ')} WHERE UserID=? AND Role<>'Admin'${condition}`,[...values,id]);
    if (!result.affectedRows) return error(res,409,'Account is protected or has stock transactions.');
    const [updated]=await pool.execute(`SELECT ${publicFields} FROM Users WHERE UserID=?`,[id]);
    res.json({user:updated[0]});
  } catch(e) { if(e.code==='ER_DUP_ENTRY') return error(res,409,'Username already exists.'); next(e); }
};
exports.deactivateUser = (req,res,next) => { req.body={status:'Inactive'}; return exports.updateUser(req,res,next); };
