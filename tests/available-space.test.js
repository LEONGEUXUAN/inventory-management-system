const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const planner=require('../public/stockroom/shared/planner-rules');
const rack={id:'R01',lengthCm:100,widthCm:100,heightCm:100,levels:3};
const goods=[{id:'G1',lengthCm:100,widthCm:100,heightCm:10}];
const allocation=(level,qty)=>({rackId:'R01',goodsId:'G1',level,qty});
test('Empty and partially occupied racks show exact free volume and largest level',()=>{
 const empty=planner.freeCapacity(rack,goods,[]);
 assert.equal(empty.remaining,3000000);assert.equal(empty.freePercent,100);assert.equal(planner.spaceState(empty),'empty');
 const c=planner.freeCapacity(rack,goods,[allocation(1,4),allocation(2,2),allocation(3,6),{...allocation(1,99),rackId:'R02'}]);
 assert.equal(c.remaining,1800000);assert.equal(c.freePercent,60);assert.equal(c.largest,800000);assert.equal(c.bestLevel,2);assert.equal(planner.spaceStyle(c).label,'60% free');
});
test('Full, almost full, empty and unknown are distinct and filter correctly',()=>{
 const full=planner.freeCapacity(rack,goods,[1,2,3].map(l=>allocation(l,10)));
 const almost=planner.freeCapacity(rack,goods,[allocation(1,10),allocation(2,10),allocation(3,9)]);
 const empty=planner.freeCapacity(rack,goods,[]);
 const unknown=planner.freeCapacity({...rack,heightCm:null},goods,[]);
 assert.equal(planner.spaceState(full),'full');assert.equal(planner.spaceState(almost),'available');
 assert.equal(planner.spaceStyle(almost).color,'#d9a021');assert.equal(planner.spaceState(unknown),'unknown');
 assert.equal([full,almost,empty,unknown].filter(c=>planner.spaceMatches(c,'available')).length,2);
 assert.equal(planner.spaceMatches(unknown,'all'),true);assert.equal(planner.spaceMatches(unknown,'empty'),false);
});
test('Missing stored dimensions and invalid level are unknown',()=>{
 assert.equal(planner.freeCapacity(rack,[],[allocation(1,1)]).known,false);
 assert.equal(planner.freeCapacity(rack,goods,[allocation(4,1)]).known,false);
});
test('Overfilled level does not subtract from separate free levels',()=>{
 const c=planner.freeCapacity(rack,goods,[allocation(1,20),allocation(2,10)]);
 assert.equal(c.overfull,true);assert.equal(c.remaining,1000000);assert.equal(c.largest,1000000);assert.equal(c.bestLevel,3);
});
test('Tiny positive free percentages do not round to full',()=>{
 assert.equal(planner.spaceStyle({known:true,empty:false,remaining:1,freePercent:.001}).label,'<0.1% free');
 assert.equal(planner.spaceStyle({known:true,empty:false,remaining:99.99,freePercent:99.99}).label,'>99.9% free');
});
test('Overview sorts all locations by free volume and opens existing assignment on largest level',()=>{
 const node=()=>({children:[],textContent:'',append(...v){this.children.push(...v)},replaceChildren(){this.children=[]},scrollIntoView(){}});
 const elements=new Map();const get=id=>{if(!elements.has(id))elements.set(id,node());return elements.get(id)};
 const calls=[];get('spaceFilter').value='all';
 const ctx=vm.createContext({get,document:{createElement:node},StockroomPlanner:planner,layoutEditing:false,storageReady:true,layoutReady:true,isAdmin:()=>true,cubicMetres:v=>String(v/1e6)+' m³',storageLabel:()=> 'Rack',storageZone:()=>({name:'Zone A'}),levelLabel:(r,l)=>'Level '+l,selectLocatedRack:id=>calls.push(['select',id]),filterRackLevel:l=>calls.push(['level',l]),openRackAssignment:()=>calls.push(['store'])});
 vm.runInContext(fs.readFileSync(require.resolve('../public/stockroom/modules/warehouse/planner-tools.js'),'utf8'),ctx);
 const small={...rack,id:'R02',levels:1},unknown={...rack,id:'R03',lengthCm:null};
 const spaces=[{rack:small,space:planner.freeCapacity(small,goods,[])},{rack,space:planner.freeCapacity(rack,goods,[allocation(1,4),allocation(2,2),allocation(3,6)])},{rack:unknown,space:planner.freeCapacity(unknown,goods,[])}];
 ctx.renderAvailableSpace(spaces);
 const rows=get('spaceOverviewRows').children;
 assert.deepEqual(rows.map(r=>r.children[0].children[0].textContent),['Rack R01','Rack R02','Rack R03']);
 assert.equal(rows[0].children[1].textContent,'1.8 m³');assert.equal(rows[0].children[2].textContent,'Level 2 · 0.8 m³');
 assert.equal(rows[2].children[3].children.length,1);
 rows[0].children[3].children[1].onclick();assert.deepEqual(calls,[['select','R01'],['level','2'],['store']]);
 ctx.isAdmin=()=>false;ctx.renderAvailableSpace(spaces);assert.equal(get('spaceOverviewRows').children[0].children[3].children.length,1);
 get('spaceFilter').value='unknown';ctx.renderAvailableSpace(spaces);assert.equal(get('spaceOverviewRows').children.length,1);
});
