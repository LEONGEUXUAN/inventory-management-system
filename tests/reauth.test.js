const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../server/middleware/reauth.middleware'),'utf8');
function setup(user){
 let compares=0;
 const module={exports:{}};
 vm.runInNewContext(source,{module,Buffer,require(name){if(name==='bcryptjs')return {compare:async(p,h)=>{compares++;return p==='correct'&&h==='test-hash';}};if(name==='../config/db')return {execute:async(sql,args)=>{assert.match(sql,/PasswordHash/);assert.equal(args[0],'U001');return [[user]];}};throw Error(name);}});
 return {verify:module.exports.verifyAdminPassword,compares:()=>compares};
}
const admin={Role:'Admin',UserID:'U001'},user={Role:'Admin',Status:'Active',PasswordHash:'test-hash'};
test('Password verification uses current database password and role, and rejects invalid inputs',async()=>{const f=setup(user);await assert.rejects(f.verify('bad',admin),{status:403});await f.verify('correct',admin);await assert.rejects(f.verify('',admin),{status:400});await assert.rejects(f.verify('correct',{...admin,Role:'Manager'}),{status:403});assert.equal(f.compares(),2);await assert.rejects(setup({...user,Status:'Inactive'}).verify('correct',admin),{status:403});});
test('Repeated permanent-delete password failures are rate limited',async()=>{const f=setup(user);for(let i=0;i<5;i++)await assert.rejects(f.verify('bad',admin),{status:403});await assert.rejects(f.verify('correct',admin),{status:429});assert.equal(f.compares(),5);});
