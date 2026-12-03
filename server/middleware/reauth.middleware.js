const bcrypt=require('bcryptjs');
const pool=require('../config/db');
const attempts=new Map();
function reject(message,status){const error=new Error(message);error.status=status;throw error;}
// Re-read the current password and role, never trust a client-supplied verification flag.
async function verifyAdminPassword(password,actor){
    if(actor?.Role!=='Admin')reject('Only Admin can permanently delete warehouses.',403);
    if(typeof password!=='string'||!password.length||Buffer.byteLength(password)>72)reject('Enter your current Admin password.',400);
    const now=Date.now();
    for(const [key,record] of attempts)if(record.until<=now)attempts.delete(key);
    const key=actor.UserID,record=attempts.get(key)||{count:0,until:now+60000};
    if(record.count>=5)reject('Too many password attempts. Try again in one minute.',429);
    record.count++;attempts.set(key,record);
    const [rows]=await pool.execute('SELECT Role, Status, PasswordHash FROM Users WHERE UserID = ?',[key]);
    const user=rows[0];
    if(!user||user.Role!=='Admin'||user.Status!=='Active'||!await bcrypt.compare(password,user.PasswordHash))reject('Incorrect Admin password or account inactive.',403);
    attempts.delete(key);
}
module.exports={verifyAdminPassword};
