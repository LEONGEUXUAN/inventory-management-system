const {test}=require('node:test');
const assert=require('node:assert/strict');
const {manageWarehouse,createWarehouse,enforceSizeRole,managementList}=require('../server/stockroom/legacy_warehouse');
const admin={Role:'Admin',UserID:'U001',Username:'admin'},manager={Role:'Manager',UserID:'U002',Username:'manager'};
function fake({status='Active',occupied=false,last=false,history=['Create'],duplicate=false,zones=false,areas=null,linked=false}={}){
  const writes=[],state={committed:false,rolledBack:false,connections:0,begun:false};
  const c={beginTransaction:async()=>{state.begun=true},commit:async()=>{state.committed=true},rollback:async()=>{state.rolledBack=true},release(){},execute:async(sql,args)=>{
    if(sql.startsWith('SELECT next_number'))return [[{next_number:1}]];
    if(sql.startsWith('SELECT * FROM warehouse WHERE'))return [[{warehouse_id:2,name:'Office',status,functional_areas:areas}]];
    if(sql.startsWith('SELECT warehouse_id FROM warehouse WHERE name'))return [duplicate?[{warehouse_id:1}]:[]];
    if(sql.startsWith('SELECT gl.goods_id'))return [occupied?[{goods_id:'G001'}]:[]];
    if(sql.startsWith('SELECT warehouse_id FROM warehouse WHERE status'))return [last?[{warehouse_id:2}]:[{warehouse_id:1},{warehouse_id:2}]];
    if(sql.startsWith('SELECT zone_id FROM zone'))return [zones?[{zone_id:'Z1'}]:[]];
    if(sql.startsWith('DELETE FROM warehouse')&&linked)throw Object.assign(Error('linked'),{code:'ER_ROW_IS_REFERENCED_2'});
    if(sql.startsWith('SELECT action FROM warehouse_audit'))return [history.map(action=>({action}))];
    if(/^(UPDATE|DELETE|INSERT) /.test(sql)){writes.push([sql,args]);return [{affectedRows:1}];}
    throw Error('Unexpected SQL '+sql);
  }};return {db:{getConnection:async()=>{state.connections++;return c;}},writes,state};
}
const act=(db,action,extra={},verify)=>manageWarehouse(db,2,{action,confirmName:'Office',...extra},admin,verify);
test('Manager cannot create or manage warehouse assets; Admin alone may resize',async()=>{
  await assert.rejects(manageWarehouse(null,2,{action:'delete'},manager),{status:403});
  await assert.rejects(createWarehouse(null,{},manager),{status:403});
  const a={mapSettings:{columns:8,rows:6,cellMetres:.5}},b={mapSettings:{...a.mapSettings,columns:9}};
  assert.throws(()=>enforceSizeRole(a,b,manager),{status:403});assert.doesNotThrow(()=>enforceSizeRole(a,a,manager));assert.doesNotThrow(()=>enforceSizeRole(a,b,admin));
});
test('Admin rename logs identity and rejects duplicate names',async()=>{const {db,writes,state}=fake();await act(db,'rename',{name:'New Office'});assert.equal(state.committed,true);assert.deepEqual(writes[0][1],['New Office',2]);assert.equal(writes[1][1][2],'U001');assert.equal(writes[1][1][4],'Rename');await assert.rejects(act(fake({duplicate:true}).db,'rename',{name:'Main'}),{status:409});});
test('Archive preserves layout; restore returns warehouse to Active',async()=>{const {db,writes}=fake();await act(db,'archive');assert.match(writes[0][0],/Archived/);assert.equal(writes[1][1][4],'Archive');assert.ok(!writes.some(([s])=>s.startsWith('DELETE')));const f=fake({status:'Archived'});await act(f.db,'restore');assert.match(f.writes[0][0],/Active/);assert.equal(f.writes[1][1][4],'Restore');});
test('Occupied warehouse cannot be deleted or archived',async()=>{for(const action of ['delete','archive']){const {db,writes,state}=fake({occupied:true});await assert.rejects(act(db,action,{},async()=>{}),/contains goods/);assert.equal(writes.length,0);assert.equal(state.rolledBack,true);}});
test('Last active warehouse protected and exact name required',async()=>{for(const action of ['delete','archive']){await assert.rejects(act(fake({last:true}).db,action,{},async()=>{}),/one active/);await assert.rejects(act(fake().db,action,{confirmName:'Wrong'},async()=>{}),/exact warehouse name/);}});
test('Recorded stock history blocks direct deletion in every state',async()=>{for(const status of ['Active','Archived','Trash']){const {db,writes}=fake({status,history:['Create','Stock movement']});await assert.rejects(act(db,'delete',{password:'test',acknowledgeUnknownHistory:true},async()=>{}),/history/);assert.equal(writes.length,0);}});
test('Legacy Trash restore preserves layout and returns warehouse to Active',async()=>{const {db,writes}=fake({status:'Trash',zones:true});await act(db,'restore');assert.match(writes[0][0],/Active/);assert.equal(writes[1][1][4],'Restore');assert.ok(!writes.some(([s])=>s.startsWith('DELETE')));});
test('Direct deletion requires an entirely empty layout in every state',async()=>{for(const status of ['Active','Archived','Trash'])for(const layout of [{zones:true},{areas:[{id:'A1'}]},{areas:'[{"id":"A1"}]'},{areas:'invalid'}]){const {db,writes}=fake({status,...layout});await assert.rejects(act(db,'delete',{password:'test'},async()=>{}),/Clear all/);assert.equal(writes.length,0);}});
test('Failed password verification does not reserve a connection or start a transaction',async()=>{const f=fake();await assert.rejects(act(f.db,'delete',{passwordVerified:true}),/password verification/);assert.equal(f.writes.length,0);assert.equal(f.state.connections,0);const bad=fake({status:'Archived'});await assert.rejects(act(bad.db,'delete',{password:'wrong'},async()=>{const e=Error('Incorrect Admin password');e.status=403;throw e;}),{status:403});assert.equal(bad.writes.length,0);assert.equal(bad.state.connections,0);assert.equal(bad.state.begun,false);assert.equal(bad.state.rolledBack,false);});
test('Unknown history requires acknowledgement before permanent deletion',async()=>{const {db,writes}=fake({history:[]});await assert.rejects(act(db,'delete',{password:'test'},async()=>{}),/history/);assert.equal(writes.length,0);});
test('Deletion verifies password before taking a connection, then keeps deletion and audit atomic',async()=>{for(const status of ['Active','Archived','Trash']){const {db,writes,state}=fake({status,areas:'[]'});let verified=false;await act(db,'delete',{password:'test'},async(password,actor)=>{assert.equal(password,'test');assert.equal(actor.UserID,'U001');assert.equal(state.connections,0);assert.equal(state.begun,false);assert.equal(writes.length,0);verified=true;});assert.equal(verified,true);assert.equal(state.connections,1);assert.deepEqual(writes.map(([q])=>q.split(' ').slice(0,3).join(' ')),['DELETE FROM warehouse','INSERT INTO warehouse_audit']);assert.equal(writes.at(-1)[1][4],'Permanent delete');assert.equal(state.committed,true);assert.ok(!JSON.stringify(writes).includes('"password"'));}});

test('Concurrent deletion and reauthentication complete with a single-connection pool', {timeout:2000}, async()=>{
  const f=fake(), acquire=f.db.getConnection;
  const waiting=[];
  let active=0;
  f.db.getConnection=async()=>{
    await new Promise(resolve=>{
      const grant=()=>{active++;resolve();};
      if(active)waiting.push(grant);else grant();
    });
    const connection=await acquire();
    return {...connection,release(){active--;waiting.shift()?.();}};
  };
  const verify=async()=>{
    const connection=await f.db.getConnection();
    try {await Promise.resolve();} finally {connection.release();}
  };
  const results=await Promise.all(Array.from({length:12},()=>act(f.db,'delete',{password:'test'},verify)));
  assert.equal(results.length,12);
  assert.ok(results.every(result=>result.ok));
  assert.equal(active,0);
  assert.equal(waiting.length,0);
});
test('Linked records roll back deletion; obsolete purge action rejected',async()=>{const f=fake({linked:true});await assert.rejects(act(f.db,'delete',{password:'test'},async()=>{}),/Linked database records/);assert.equal(f.state.rolledBack,true);assert.equal(f.writes.length,0);await assert.rejects(act(fake().db,'purge'),/Invalid management action/);});
test('Management list treats old Trash as Archived without any database mutation',async()=>{const row={warehouse_id:2,name:'Office',status:'Trash',grid_columns:10,grid_rows:10,cell_metres:.5,zone_count:0,position_count:0,allocations:0,created_here:1,movements:0,functional_areas:'[]'};const c={beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release(){},execute:async sql=>{if(sql.startsWith('SELECT w.*'))return [[row,{...row,warehouse_id:3,status:'Active',functional_areas:'[{"id":"A1"}]'}]];if(sql.startsWith('SELECT audit_id'))return [[]];throw Error('Unexpected query '+sql);}};const list=await managementList({getConnection:async()=>c});assert.equal(list.warehouses[0].status,'Archived');assert.equal(list.warehouses[0].canDelete,true);assert.equal(list.warehouses[1].hasLayout,true);assert.equal(list.warehouses[1].canDelete,false);});
