const test=require('node:test');
const assert=require('node:assert/strict');
const {readSnapshot}=require('../server/stockroom/legacy_goods');
const {validateLayout,validateOccupancy,planMove,changeLayout,createWarehouse}=require('../server/stockroom/legacy_warehouse');
const wh=[{warehouse_id:1,status:'Active',name:'Main',grid_columns:40,grid_rows:24,cell_metres:.5},{warehouse_id:2,status:'Active',name:'Office',grid_columns:8,grid_rows:6,cell_metres:.5}];
const zones=[{zone_id:'Z1',warehouse_id:1,name:'A',map_x:0,map_y:0,map_width:160,map_height:120,zone_type:'Mixed',assigned_type:null,storage_type:'Flexible'},{zone_id:'Z2',warehouse_id:2,name:'B',map_x:0,map_y:0,map_width:160,map_height:120,zone_type:'Mixed',assigned_type:null,storage_type:'Flexible'}];
const racks=[{rack_id:'R01',zone_id:'Z1',map_x:0,map_y:20,map_width:40,map_height:40,levels:1,length_cm:10,width_cm:10,level_height_cm:10,assigned_type:null,location_type:'Rack'},{rack_id:'R02',zone_id:'Z2',map_x:0,map_y:20,map_width:40,map_height:40,levels:1,length_cm:10,width_cm:10,level_height_cm:10,assigned_type:null,location_type:'Floor'}];
const goods=[{goods_id:'G001',name:'Item',category:'Test',total_qty:10,unit:'Unit',safety_status:'Normal',low_stock_threshold:null,length_cm:1,width_cm:1,height_cm:1,image_data:null}];
const alloc=[{goods_id:'G001',rack_id:'R01',level_no:1,qty:3,warehouse_id:1,warehouse_name:'Main',zone_name:'A',location_type:'Rack'},{goods_id:'G001',rack_id:'R02',level_no:1,qty:4,warehouse_id:2,warehouse_name:'Office',zone_name:'B',location_type:'Floor'}];
function fake(){const writes=[];const c={beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release:()=>{},execute:async(sql,args)=>{
if(sql.startsWith('SELECT * FROM goods WHERE'))return [goods];
if(sql.startsWith('SELECT gl.*'))return [alloc];
if(sql.startsWith('SELECT * FROM warehouse'))return [wh];
if(sql.startsWith('SELECT * FROM zone'))return [zones.filter(z=>z.warehouse_id===args[0])];
if(sql.startsWith('SELECT r.*'))return [racks.filter(r=>zones.some(z=>z.zone_id===r.zone_id&&z.warehouse_id===args[0]))];
if(sql==='SELECT * FROM id_sequence')return [[{entity:'goods',next_number:2},{entity:'zone',next_number:3},{entity:'rack',next_number:3}]];
if(sql.includes('SELECT next_number FROM id_sequence'))return [[{next_number:3}]];
if(sql.startsWith('SELECT warehouse_id FROM warehouse WHERE name'))return [[]];
if(sql.startsWith('SELECT zone_id FROM zone'))return [[]];
if(sql.startsWith('INSERT INTO warehouse')){writes.push([sql,args]);return [{insertId:2}];}
if(/^(UPDATE|INSERT|DELETE) /.test(sql)){writes.push([sql,args]);return [{}];}
throw Error('Unexpected SQL: '+sql);
}};return {c,writes,db:{getConnection:async()=>c}};}
test('Snapshot isolates maps but includes company-wide allocations',async()=>{const {c}=fake();const a=await readSnapshot(c,1),b=await readSnapshot(c,2);assert.equal(a.layout.warehouseId,1);assert.deepEqual(a.layout.racks.map(r=>r.id),['R01']);assert.deepEqual(b.layout.racks.map(r=>r.id),['R02']);assert.equal(b.layout.racks[0].locationType,'Floor');assert.equal(a.locations.reduce((s,a)=>s+a.qty,0),7);assert.equal(b.locations.length,2);assert.notEqual(a.layout.version,b.layout.version);await assert.rejects(readSnapshot(c,99),/Warehouse not found/);});
test('Flexible permits Rack and Floor simultaneously, enforces single level and type compatibility',async()=>{const {c}=fake();const {layout}=await readSnapshot(c,1);const newFloor={...layout.racks[0],id:'R03',x:60,w:4,h:4,locationType:'Floor'};const next={...layout,racks:[...layout.racks,newFloor],nextRack:4};assert.equal(validateLayout(next,layout).racks[1].locationType,'Floor');assert.throws(()=>validateLayout({...next,racks:[layout.racks[0],{...newFloor,levels:2}]},layout),/exactly one level/);assert.throws(()=>validateLayout({...next,zones:next.zones.map(z=>({...z,storageType:'Rack'}))},layout),/does not match/);});
test('Other warehouses do not block saving a valid layout; local occupied rack cannot be removed',async()=>{const {c}=fake();const a=await readSnapshot(c,1);assert.doesNotThrow(()=>validateOccupancy(a.layout,a));assert.throws(()=>validateOccupancy({...a.layout,racks:[]},a),/occupied rack/);});
test('Global unassigned quantity excludes stock in other warehouses; cross-warehouse direct move rejected',async()=>{const {c}=fake();const a=await readSnapshot(c,1);const move={goodsId:'G001',goodsVersion:a.goods[0].version,layoutVersion:a.layout.version,source:null,destination:{rackId:'R01',level:1},sourceAvailable:3,destinationQty:3,qty:3};assert.equal(planMove(a,move).destQty,6);assert.throws(()=>planMove(a,{...move,qty:4}),/Insufficient source/);assert.throws(()=>planMove(a,{...move,source:{rackId:'R02',level:1},sourceAvailable:4}),/Invalid storage location/);});
test('Layout update targets selected warehouse and its own zones and racks only',async()=>{const {c,db,writes}=fake();const data=await readSnapshot(c,2);await changeLayout(db,{version:data.layout.version,layout:data.layout},2);assert.equal(writes.find(([q])=>q.startsWith('UPDATE warehouse'))[1].at(-1),2);assert.equal(writes.find(([q])=>q.startsWith('UPDATE zone'))[1].at(-1),'Z2');assert.equal(writes.find(([q])=>q.startsWith('UPDATE rack'))[1].at(-1),'R02');await assert.rejects(changeLayout(db,{version:data.layout.version,layout:{...data.layout,warehouseId:1}},2),/Wrong warehouse/);});
test('Simple creation creates one full-size Flexible Mixed zone; Custom does not create zones',async()=>{for(const initialLayout of ['simple','custom']){const {db,writes}=fake();await createWarehouse(db,{name:'Office',columns:8,rows:6,cellMetres:.5,initialLayout});const zone=writes.find(([q])=>q.startsWith('INSERT INTO zone'));if(initialLayout==='simple'){assert.ok(zone);assert.match(zone[0],/Mixed.*Flexible/);assert.deepEqual(zone[1].slice(-2),[160,120]);}else assert.equal(zone,undefined);}});

test('Archived warehouses are excluded from snapshot selection',async()=>{const {c}=fake();wh[1].status='Archived';try{const a=await readSnapshot(c);assert.deepEqual(a.warehouses.map(w=>w.id),[1]);await assert.rejects(readSnapshot(c,2),/Warehouse not found/);}finally{wh[1].status='Active';}});

test('Trash warehouse cannot be selected or edited',async()=>{const {c,db}=fake();const original=await readSnapshot(c,2);wh[1].status='Trash';try{assert.deepEqual((await readSnapshot(c)).warehouses.map(w=>w.id),[1]);await assert.rejects(readSnapshot(c,2),{status:404});await assert.rejects(changeLayout(db,{version:original.layout.version,layout:original.layout},2),{status:404});await assert.rejects(require('../server/stockroom/legacy_warehouse').moveGoods(db,{},2),{status:404});}finally{wh[1].status='Active';}});

test('Explicit cross-warehouse transfer validates both racks, conserves allocation and audits both warehouses',async()=>{
 const {c,db,writes}=fake();const dest=await readSnapshot(c,1),source=await readSnapshot(c,2);
 const body={goodsId:'G001',goodsVersion:dest.goods[0].version,layoutVersion:dest.layout.version,source:{rackId:'R02',level:1},sourceWarehouseId:2,destination:{rackId:'R01',level:1},sourceAvailable:4,destinationQty:3,qty:2};
 assert.deepEqual(planMove(dest,body,source.layout),{sourceQty:2,destQty:5});
 await require('../server/stockroom/legacy_warehouse').moveGoods(db,body,1,{UserID:'U001',Username:'admin',Role:'Admin'});
 assert.deepEqual(writes.find(([q])=>q.startsWith('UPDATE goods_location'))[1],[2,'G001','R02',1]);
 assert.deepEqual(writes.find(([q])=>q.startsWith('INSERT INTO goods_location'))[1],[ 'G001','R01',1,5,5]);
 assert.deepEqual(writes.filter(([q])=>q.startsWith('INSERT INTO warehouse_audit')).map(([,p])=>p[0]),[1,2]);
 assert.ok(!writes.some(([q])=>q.startsWith('UPDATE goods SET')));
 for(const invalid of [{...body,qty:5},{...body,sourceAvailable:3},{...body,destinationQty:2},{...body,source:{rackId:'R02',level:2}},{...body,sourceWarehouseId:3},{...body,destination:null}])assert.throws(()=>planMove(dest,invalid,source.layout));
 const tooSmall={...dest,layout:{...dest.layout,racks:dest.layout.racks.map(r=>({...r,lengthCm:1,widthCm:1,heightCm:1}))}};
 assert.throws(()=>planMove(tooSmall,body,source.layout),/capacity/);
 const incompatible={...dest,layout:{...dest.layout,zones:dest.layout.zones.map(z=>({...z,zoneType:'Designated',assignedType:'Fragile'}))}};
 assert.throws(()=>planMove(incompatible,body,source.layout));
 wh[1].status='Archived';try{await assert.rejects(require('../server/stockroom/legacy_warehouse').moveGoods(db,body,1),/Invalid transfer source warehouse/);}finally{wh[1].status='Active';}
});

test('Failure while recording destination or source audit triggers rollback, not commit',async()=>{
 const {c,db}=fake();const dest=await readSnapshot(c,1);let rolledBack=0,committed=0;const execute=c.execute;
 c.rollback=async()=>{rolledBack++;};c.commit=async()=>{committed++;};
 c.execute=async(q,p)=>{if(q.startsWith('INSERT INTO warehouse_audit')&&p[0]===2)throw Error('Simulated audit failure');return execute(q,p);};
 const body={goodsId:'G001',goodsVersion:dest.goods[0].version,layoutVersion:dest.layout.version,source:{rackId:'R02',level:1},sourceWarehouseId:2,destination:{rackId:'R01',level:1},sourceAvailable:4,destinationQty:3,qty:2};
 await assert.rejects(require('../server/stockroom/legacy_warehouse').moveGoods(db,body,1,{UserID:'U001',Username:'admin',Role:'Admin'}),/Simulated audit failure/);
 assert.equal(rolledBack,1);assert.equal(committed,0);
});
