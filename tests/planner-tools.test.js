const {test}=require('node:test');const assert=require('node:assert/strict');
const planner=require('../public/stockroom/shared/planner-rules');
const {validateLayout,changeLayout}=require('../server/stockroom/legacy_warehouse');
const {readSnapshot}=require('../server/stockroom/legacy_goods');
const bounds={w:160,h:120};const a={id:'A1',name:'Path',type:'Walkway',x:80,y:20,w:40,h:40};
const rack={id:'R01',zoneId:'Z1',x:0,y:20,w:40,h:40,levels:2,locationType:'Rack',lengthCm:10,widthCm:10,heightCm:10};
const old={warehouseId:1,zones:[{id:'Z1',name:'Room',x:0,y:0,w:160,h:120,zoneType:'Mixed',storageType:'Flexible',assignedType:null}],racks:[rack],areas:[],nextZone:2,nextRack:2,mapSettings:{columns:8,rows:6,cellMetres:.5}};
test('Functional area can be inside a full-room zone',()=>assert.deepEqual(validateLayout({...old,areas:[a]},old).areas,[a]));
test('Functional areas reject overlaps with racks, each other and out-of-bounds geometry',()=>{for(const areas of [[{...a,x:20}],[a,{...a,id:'A2',type:'Obstacle'}],[{...a,x:140}],[{...a,w:10}]])assert.throws(()=>planner.validateAreas(areas,[rack],bounds));});
test('Malformed types and duplicate IDs rejected',()=>{assert.throws(()=>planner.validateAreas([{...a,type:'Invalid'}],[],bounds));assert.throws(()=>planner.validateAreas([a,{...a,x:0}],[],bounds));});
test('Rack edits that enter an area are blocked by server validation',()=>assert.throws(()=>validateLayout({...old,areas:[a],racks:[{...rack,x:80}]},old),/overlap storage/));
test('Area deletion explicit; old clients cannot silently omit existing areas',()=>{assert.throws(()=>validateLayout({...old,areas:undefined},{...old,areas:[a]}));assert.deepEqual(validateLayout({...old,areas:[]},{...old,areas:[a]}).areas,[]);});
test('Capacity is volume across levels, with allocations in other racks excluded',()=>{const c=planner.capacity(rack,[{id:'G1',lengthCm:5,widthCm:5,heightCm:4}],[{rackId:'R01',goodsId:'G1',qty:10},{rackId:'R02',goodsId:'G1',qty:10}]);assert.equal(c.percent,50);assert.equal(c.total,2000);assert.equal(planner.capacityStyle(c).label,'50%');});
test('Unknown dimensions are not counted as empty or zero',()=>{assert.equal(planner.capacity({...rack,lengthCm:null},[],[]).known,false);assert.equal(planner.capacity(rack,[{id:'G1'}],[{rackId:'R01',goodsId:'G1',qty:1}]).known,false);assert.equal(planner.capacity(rack,[],[]).percent,0);});
test('Capacity does not clamp overfull values',()=>{const c=planner.capacity(rack,[{id:'G1',lengthCm:10,widthCm:10,heightCm:10}],[{rackId:'R01',goodsId:'G1',qty:3}]);assert.equal(c.percent,150);assert.equal(planner.capacityStyle(c).label,'150%');});
test('Area persistence uses selected warehouse and is included in layout version',async()=>{
 const rows=[{warehouse_id:1,status:'Active',name:'Room',grid_columns:8,grid_rows:6,cell_metres:.5,functional_areas:null},{warehouse_id:2,status:'Active',name:'Other',grid_columns:8,grid_rows:6,cell_metres:.5,functional_areas:[{...a,name:'Other'}]}];
 const c={beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release(){},execute:async(q,p)=>{if(q.startsWith('SELECT * FROM warehouse'))return [rows];if(q.startsWith('SELECT * FROM goods')||q.startsWith('SELECT gl.*')||q.startsWith('SELECT * FROM zone')||q.startsWith('SELECT r.*'))return [[]];if(q.startsWith('SELECT * FROM id_sequence'))return [[{entity:'goods',next_number:1},{entity:'zone',next_number:1},{entity:'rack',next_number:1}]];if(q.startsWith('SELECT next_number'))return [[{next_number:1}]];if(q.startsWith('UPDATE warehouse')){rows.find(w=>w.warehouse_id===p.at(-1)).functional_areas=p[3];return [{}];}if(q.startsWith('UPDATE id_sequence'))return [{}];throw Error(q);}};
 const db={getConnection:async()=>c};const before=await readSnapshot(c,1);const after=await changeLayout(db,{version:before.layout.version,layout:{...before.layout,areas:[a]}},1);assert.deepEqual(after.layout.areas,[a]);assert.notEqual(after.layout.version,before.layout.version);assert.equal((await readSnapshot(c,2)).layout.areas[0].name,'Other');await assert.rejects(changeLayout(db,{version:before.layout.version,layout:before.layout},1),/Layout changed/);
});

test('Pedestrian routes may intersect and join doors, but not obstacles or vehicle lanes',()=>{const b={...a,id:'A2',type:'Emergency Route'};assert.equal(planner.validateAreas([a,b],[],bounds).length,2);assert.throws(()=>planner.validateAreas([a,{...b,type:'Vehicle Lane'}],[],bounds));assert.equal(planner.validateAreas([{...a,type:'Vehicle Lane'},{...b,type:'Vehicle Lane'}],[],bounds).length,2);const door={...b,type:'Emergency Exit',x:120,w:40};assert.equal(planner.validateAreas([{...a,w:60},door],[],bounds).length,2);});
test('New doors require boundary; legacy interior markers stay valid until geometry changes',()=>{const door={...a,type:'Emergency Exit'};assert.throws(()=>planner.validateAreas([door],[],bounds),/boundary/);assert.deepEqual(planner.validateAreas([door],[],bounds,[door]),[door]);assert.throws(()=>planner.validateAreas([{...door,x:60}],[],bounds,[door]),/boundary/);const snapped=planner.snapDoor({...door},bounds);assert.ok(planner.boundaryEdge(snapped,bounds));assert.equal(planner.validateAreas([snapped],[],bounds).length,1);});

test('Door badge stays within map bounds at corners and on every wall, including zoom',()=>{
 const vm=require('node:vm'),fs=require('node:fs');const ctx=vm.createContext({});
 vm.runInContext(fs.readFileSync(require.resolve('../public/stockroom/modules/warehouse/planner-tools.js'),'utf8'),ctx);
 for(const zoom of [.5,1,1.6])for(const [edge,area] of [['left',{x:0,y:0,w:20,h:100}],['right',{x:140,y:20,w:20,h:100}],['top',{x:0,y:0,w:20,h:20}],['bottom',{x:140,y:100,w:20,h:20}]]){
  const p=ctx.doorBadgePosition(area,160,120,zoom,edge),x=p.left+area.x*zoom,y=p.top+area.y*zoom;
  assert.equal(p.hide,false);assert.ok(x>=0&&x+38<=160*zoom&&y>=0&&y+18<=120*zoom);
 }
 assert.equal(ctx.doorBadgePosition({x:0,y:0,w:20,h:20},80,60,.15,'left').hide,true);
});
