// HTTP integration tests with in-memory substitutes for MySQL and stockroom writes.
// No existing database is opened or mutated. Run npm run test:auth.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const bcrypt=require('bcryptjs');
const hash=bcrypt.hashSync('TestPassword123',4);
const rows=[{UserID:'U001',Username:'admin',PasswordHash:hash,Role:'Admin',Status:'Active'},{UserID:'U002',Username:'staff01',PasswordHash:hash,Role:'Staff',Status:'Active'}];
const publicRow=(r)=>{const {PasswordHash,...rest}=r;return rest;};
const mock={async execute(sql,args=[]){
  if(sql.startsWith('SELECT')){
    let selected=rows;
    if(sql.includes('WHERE UserID'))selected=rows.filter(r=>r.UserID===args[0]);
    if(sql.includes('WHERE Username'))selected=rows.filter(r=>r.Username===args[0]);
    if(sql.startsWith('SELECT UserID FROM'))return [selected.map(r=>({UserID:r.UserID}))];
    return [selected.map(r=>sql.includes('PasswordHash')?{...r}:publicRow(r))];
  }
  if(sql.startsWith('INSERT')){const [UserID,Username,PasswordHash]=args;rows.push({UserID,Username,PasswordHash,Role:'Staff',Status:'Active'});return [{affectedRows:1}];}
  if(sql.startsWith('UPDATE')){
    const target=rows.find(r=>r.UserID===args.at(-1)&&r.Role!=='Admin');if(!target)return [{affectedRows:0}];
    const keys=sql.split(' SET ')[1].split(' WHERE ')[0].split(', ').map(x=>x.split('=')[0]);keys.forEach((k,i)=>target[k]=args[i]);return [{affectedRows:1}];
  }
  throw new Error('Unexpected test SQL: '+sql);
}};
function replaceModule(name,exports){const id=require.resolve(name);require.cache[id]={id,filename:id,loaded:true,exports};}
replaceModule('../server/config/db',mock);
replaceModule('../server/stockroom/db',{query:async()=>[[{ok:1}]]});
replaceModule('../server/stockroom/legacy_goods',{snapshot:async()=>({goods:[]}),changeGoods:async()=>({ok:true})});
replaceModule('../server/stockroom/legacy_warehouse',{changeLayout:async()=>({ok:true}),moveGoods:async()=>({ok:true})});
const app=require('../server/app');
test('Unified HTTP RBAC: login, create, promote, revoke, protected admin, logout',async(t)=>{
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));
  const base='http://127.0.0.1:'+server.address().port;
  async function request(path,method='GET',body,cookie){const res=await fetch(base+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:res.status,body:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};}
  const login=async username=>request('/api/auth/login','POST',{username,password:'TestPassword123'});
  assert.equal((await request('/api/stockroom/snapshot')).status,401);
  assert.equal((await request('/api/auth/login','POST',{username:'admin',password:'bad'})).status,401);
  const admin=await login('admin'),staff=await login('staff01');assert.equal(admin.status,200);assert.equal(staff.status,200);assert.equal(admin.body.user.PasswordHash,undefined);
  const a=admin.cookie,s=staff.cookie;assert.ok(a&&s);
  assert.equal((await request('/api/stockroom/snapshot','GET',undefined,s)).status,200);
  for(const [path,method] of [['/api/stockroom/goods','POST'],['/api/stockroom/goods/G001','PUT'],['/api/stockroom/goods/G001','DELETE'],['/api/stockroom/layout','PUT'],['/api/stockroom/locations/move','POST'],['/api/users','POST'],['/api/users/U002','PUT']])assert.equal((await request(path,method,{},s)).status,403,path);
  assert.equal((await request('/api/users','GET',undefined,s)).body.data.length,1);
  assert.equal((await request('/api/users','POST',{username:'newstaff',password:'TestPassword123',role:'Admin'},a)).status,400);
  const created=await request('/api/users','POST',{username:'newstaff',password:'TestPassword123'},a);assert.equal(created.status,201);assert.equal(created.body.user.Role,'Staff');assert.notEqual(rows.at(-1).PasswordHash,'TestPassword123');
  assert.equal((await request('/api/users/U001','PUT',{role:'Staff'},a)).status,403);
  assert.equal((await request('/api/users/U001','DELETE',undefined,a)).status,403);
  assert.equal((await request('/api/users/U002','PUT',{role:'Admin'},a)).status,400);
  assert.equal((await request('/api/users/U002','PUT',{role:'Manager'},a)).status,200);
  assert.equal((await request('/api/auth/me','GET',undefined,s)).body.user.Role,'Manager');
  assert.equal((await request('/api/stockroom/layout','PUT',{},s)).status,200);
  assert.equal((await request('/api/stockroom/goods','POST',{},s)).status,201);
  assert.equal((await request('/api/stockroom/locations/move','POST',{},s)).status,200);
  assert.equal((await request('/api/users/U003','PUT',{role:'Manager'},s)).status,403);
  assert.equal((await request('/api/users/U002','PUT',{role:'Staff'},a)).status,200);
  assert.equal((await request('/api/stockroom/layout','PUT',{},s)).status,403);
  assert.equal((await request('/api/users/U002','PUT',{status:'Inactive'},a)).status,200);
  assert.equal((await request('/api/auth/me','GET',undefined,s)).status,401);
  assert.equal((await login('staff01')).status,401);
  assert.equal((await request('/api/stockroom/layout','PUT',{},a)).status,200);
  assert.equal((await request('/api/auth/logout','POST',{},a)).status,200);
  assert.equal((await request('/api/auth/me','GET',undefined,a)).status,401);
});
