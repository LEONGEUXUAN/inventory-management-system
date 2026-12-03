// MySQL 8.0.16+; run explicitly from a trusted local terminal, with server stopped.
require('dotenv').config();
const pool = require('../server/config/db');
const bcrypt = require('bcryptjs');
const readline = require('node:readline');
const {Writable} = require('node:stream');
const quote = name => '`'+String(name).replace(/`/g,'``')+'`';
function passwordPrompt(label) {
  return new Promise(resolve => {
    process.stdout.write(label);
    const output = new Writable({write(_chunk,_encoding,callback){callback();}});
    const rl = readline.createInterface({input:process.stdin,output,terminal:!!process.stdin.isTTY});
    rl.question('', answer => {rl.close();process.stdout.write('\n');resolve(answer);});
  });
}
async function migrate() {
  const [admins] = await pool.query("SELECT UserID, Username FROM Users WHERE Role='Admin'");
  if (admins.length > 1) throw new Error('More than one Admin exists. Resolve duplicate Admin accounts manually before migration; no accounts were changed.');
  const [bad] = await pool.query("SELECT UserID FROM Users WHERE Role NOT IN ('Admin','Manager','Staff')");
  if (bad.length) throw new Error('Unknown existing user role. Resolve it manually first.');
  const [checks] = await pool.query(`SELECT tc.CONSTRAINT_NAME, cc.CHECK_CLAUSE FROM information_schema.TABLE_CONSTRAINTS tc
    JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME
    WHERE tc.TABLE_SCHEMA=DATABASE() AND LOWER(tc.TABLE_NAME)='users' AND tc.CONSTRAINT_TYPE='CHECK'`);
  const roleChecks=checks.filter(c=>/\brole\b/i.test(c.CHECK_CLAUSE));
  // Add the new constraint before removing the old one, so roles are never unrestricted.
  if (!roleChecks.some(c=>c.CONSTRAINT_NAME==='chk_users_rbac_role' && /manager/i.test(c.CHECK_CLAUSE))) {
    await pool.query("ALTER TABLE Users ADD CONSTRAINT chk_users_rbac_role CHECK (Role IN ('Admin','Manager','Staff'))");
  }
  for (const c of roleChecks) {
    if (c.CONSTRAINT_NAME !== 'chk_users_rbac_role' && !/manager/i.test(c.CHECK_CLAUSE)) {
      await pool.query('ALTER TABLE Users DROP CHECK '+quote(c.CONSTRAINT_NAME));
    }
  }
  const [columns]=await pool.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND LOWER(TABLE_NAME)='users' AND COLUMN_NAME='AdminSlot'");
  if (!columns.length) await pool.query("ALTER TABLE Users ADD COLUMN AdminSlot TINYINT GENERATED ALWAYS AS (CASE WHEN Role='Admin' THEN 1 ELSE NULL END) STORED");
  const [indexes]=await pool.query("SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND LOWER(TABLE_NAME)='users' AND INDEX_NAME='uq_users_single_admin'");
  if (!indexes.length) await pool.query('ALTER TABLE Users ADD UNIQUE INDEX uq_users_single_admin (AdminSlot)');
  console.log('Role migration complete. Existing user and inventory records preserved.');
  return admins[0];
}
async function main() {
  const existing=await migrate();
  if (process.argv.includes('--migrate-only')) {
    if (!existing) console.log('No Admin exists. Run npm run setup:auth to create one.');
    return;
  }
  const username=existing?.Username || 'admin';
  console.log(existing ? `Reset password for existing Admin: ${username}` : `Create the only Admin account: ${username}`);
  const password=process.env.IMS_ADMIN_SETUP_PASSWORD || await passwordPrompt('New Admin password (12+ characters; hidden): ');
  const confirm=process.env.IMS_ADMIN_SETUP_PASSWORD || await passwordPrompt('Confirm password: ');
  if (password!==confirm || password.length<12 || Buffer.byteLength(password)>72) throw new Error('Passwords must match, contain at least 12 characters and at most 72 UTF-8 bytes.');
  const hash=await bcrypt.hash(password,12);
  if (existing) {
    await pool.execute("UPDATE Users SET PasswordHash=?, Status='Active' WHERE UserID=? AND Role='Admin'",[hash,existing.UserID]);
  } else {
    const [rows]=await pool.execute('SELECT UserID,Username FROM Users');
    if (rows.some(u=>u.Username.toLowerCase()==='admin')) throw new Error('Username admin already belongs to a non-Admin account. Resolve manually.');
    const used=new Set(rows.map(u=>u.UserID));
    let id;
    for(let i=1;i<=999;i++){const candidate='U'+String(i).padStart(3,'0');if(!used.has(candidate)){id=candidate;break;}}
    if(!id) throw new Error('No user ID available.');
    await pool.execute("INSERT INTO Users (UserID,Username,PasswordHash,Role,Status) VALUES (?,?,?,'Admin','Active')",[id,username,hash]);
  }
  console.log(`Admin setup complete. Sign in as ${username}.`);
}
main().catch(e=>{console.error('Setup failed:',e.message);process.exitCode=1;}).finally(()=>pool.end());
