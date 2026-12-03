const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const p=require('../public/stockroom/shared/planner-rules');
const {validateLayout,validateOccupancy}=require('../server/stockroom/legacy_warehouse');
const source=fs.readFileSync(require.resolve('../public/stockroom/modules/warehouse/resize-panel.js'),'utf8');
const rack={id:'R01',zoneId:'Z1',locationType:'Rack',x:40,y:60,w:80,h:40,lengthCm:200,widthCm:100,heightCm:80,levels:2};
const layout={zones:[{id:'Z1',name:'A',x:0,y:0,w:240,h:240,storageType:'Flexible'}],racks:[rack],areas:[],mapSettings:{columns:14,rows:14,cellMetres:.5},nextZone:2,nextRack:2};
const hasDimensions=r=>['lengthCm','widthCm','heightCm'].every(k=>Number.isFinite(r[k])&&r[k]>=.1&&r[k]<=100000);
const volume=r=>r.lengthCm*r.widthCm*r.heightCm;
function setup(goods=[],locations=[]){const ctx=vm.createContext({StockroomPlanner:p,hasDimensions,goodsLocations:locations,goodsList:goods,volume,rackLevels:r=>r.levels,levelLabel:(r,l)=>'Level '+l,fitsRack:(g,r)=>[g.lengthCm,g.widthCm,g.heightCm].sort((a,b)=>a-b).every((v,i)=>v<=[r.lengthCm,r.widthCm,r.heightCm].sort((a,b)=>a-b)[i]),levelUsage:(r,l)=>({used:locations.filter(a=>a.level===l&&a.rackId===r.id).reduce((sum,a)=>{const g=goods.find(g=>g.id===a.goodsId);return sum+(g&&hasDimensions(g)?volume(g)*a.qty:0);},0)})});vm.runInContext(source,ctx);return ctx;}
test('Manual input updates map footprint without mutating saved rack, level count or height',()=>{const c=setup();const r=c.resizeFromInput(rack,'2.5','1.25',.5);assert.deepEqual([r.w,r.h,r.heightCm,r.levels],[100,50,80,2]);assert.equal(rack.w,80);assert.doesNotThrow(()=>validateLayout({...layout,racks:[r]},layout));});
test('Empty, negative and out-of-range values do not generate a draft',()=>{const c=setup();for(const length of ['',0,-1,Infinity,1001])assert.equal(c.resizeFromInput(rack,length,1,.5),null);});
test('North-west resize preserves opposite edge; grid scale and snap update true dimensions',()=>{const c=setup();const r=c.resizeFromPointer(rack,'nw',{x:-20,y:-20},.5,20);assert.deepEqual([r.x,r.y,r.w,r.h,r.lengthCm,r.widthCm],[20,40,100,60,250,150]);assert.equal(r.x+r.w,rack.x+rack.w);assert.equal(r.y+r.h,rack.y+rack.h);});
test('Horizontal handle preserves exact unmodified width and physical height',()=>{const c=setup(),base={...rack,widthCm:100.5};const r=c.resizeFromPointer(base,'e',{x:20,y:70},.5,20);assert.equal(r.widthCm,100.5);assert.equal(r.heightCm,80);assert.equal(r.h,40);});
test('Occupied level cannot shrink below known volume or item dimensions',()=>{const goods=[{id:'G1',name:'Box',status:'Normal',lengthCm:100,widthCm:80,heightCm:50}];const locations=[{goodsId:'G1',rackId:'R01',level:2,qty:3}];const c=setup(goods,locations);const next=c.resizeFromInput(rack,'1','1',.5);assert.match(c.resizeOccupancyError(rack,next),/Insufficient volume at Level 2/);assert.throws(()=>validateOccupancy({...layout,racks:[next]},{layout,goods,locations}),/Insufficient known volume/);});
test('Unknown goods block shrinking but not expansion',()=>{const goods=[{id:'G1',name:'Unknown',status:'Normal'}];const locations=[{goodsId:'G1',rackId:'R01',level:1,qty:1}];const c=setup(goods,locations);assert.match(c.resizeOccupancyError(rack,c.resizeFromInput(rack,'1','1',.5)),/unknown/);assert.equal(c.resizeOccupancyError(rack,c.resizeFromInput(rack,'2.5','1.5',.5)),'');});
test('Floor uses the same resize operation and retains one level',()=>{const c=setup(),floor={...rack,locationType:'Floor',levels:1};const r=c.resizeFromPointer(floor,'se',{x:20,y:20},.5,20);assert.equal(r.levels,1);assert.equal(r.heightCm,80);assert.doesNotThrow(()=>validateLayout({...layout,racks:[r]},{...layout,racks:[floor]}));});
test('Invalid expansion outside zone rejected by existing server geometry validation',()=>{const c=setup(),r=c.resizeFromInput(rack,'10','10',.5);assert.throws(()=>validateLayout({...layout,racks:[r]},layout));});

test('Legacy rack drafts infer only missing planar dimensions; height stays unset and original is unchanged',()=>{
    const c=setup(),old={...rack,lengthCm:null,widthCm:null,heightCm:null};
    const next=c.resizeInitialItem(old,.5);
    assert.deepEqual([next.lengthCm,next.widthCm,next.heightCm,next.levels],[200,100,null,2]);
    assert.equal(old.lengthCm,null);assert.equal(old.heightCm,null);
    const resized=c.resizeFromInput(next,'2.5','1',.5);
    assert.equal(resized.w,100);assert.equal(resized.heightCm,null);
    assert.equal(c.resizeFromPointer(next,'e',{x:20,y:0},.5,20).heightCm,null);
});
test('Missing height is required, configured height is retained and invalid values are rejected',()=>{
    const c=setup();assert.equal(c.resizeInitialItem(rack,.5).heightCm,80);
    for(const value of ['',0,-1,1001,Infinity])assert.equal(c.resizeCm(value),null);
    assert.equal(c.resizeCm('1.2'),120);
});
function mockPanel(old=rack,goods=[],locations=[]){
    const c=setup(goods,locations),elements=new Map(),writes=[],tabs=[];
    const make=()=>({hidden:true,style:{},dataset:{},classList:{toggle(){},add(){},remove(){}},setAttribute(){},appendChild(){},remove(){},querySelector(){return null;},querySelectorAll(){return [];},addEventListener(){},focus(){},getBoundingClientRect(){return {left:100,right:180,top:200};},offsetWidth:270,offsetHeight:350});
    const get=id=>{if(!elements.has(id))elements.set(id,make());return elements.get(id);};
    const el=make();el.dataset.id=old.id;get('warehouseMap').querySelectorAll=()=>[el];
    const state={...layout,version:1,racks:[old]};
    Object.assign(c,{layoutEditing:true,warehouseWritePending:false,storageReady:true,isAdmin:()=>true,selectedObject:{kind:'rack',id:old.id},plannerSelection:new Map(),warehouseLayout:state,selectedWarehouseId:1,objectIn:(l,s)=>l.racks.find(r=>r.id===s.id),lockedGeometry:()=>false,get,document:{createElement:make,addEventListener(){}},window:{innerWidth:1100,innerHeight:800,addEventListener(){}},mapSettings:l=>l.mapSettings,positionObject(){},addResizeHandles(){},ribbonTab:'properties',setRibbonTab:t=>tabs.push(t),layoutMessage(){},isFloor:r=>r.locationType==='Floor',cubicMetres:v=>v/1000000+' m³',copyLayout:()=>JSON.parse(JSON.stringify(state)),validLayout:l=>{try{validateLayout(l,state);return true;}catch(e){return false;}},classificationError:()=>'',commitLayout:async l=>writes.push(l)});
    c.initResizePanel();return {c,get,writes,tabs};
}
test('Unconfigured rack opens floating panel instead of Properties; setting height enables Apply',async()=>{
    const old={...rack,lengthCm:null,widthCm:null,heightCm:null};const {c,get,writes,tabs}=mockPanel(old);
    c.openResizePanel();assert.equal(get('resizePanel').hidden,false);assert.deepEqual(tabs,['layout']);
    assert.equal(get('resizeLength').value,2);assert.equal(get('resizeWidth').value,1);assert.equal(get('resizeHeight').value,'');
    assert.equal(get('resizeArea').textContent,'2 m²');assert.equal(get('resizeTotal').textContent,'Not configured');assert.equal(get('resizeApply').disabled,true);
    await c.applyResizePanel({preventDefault(){}});assert.equal(writes.length,0);
    get('resizeHeight').value='1';get('resizeHeight').oninput();assert.equal(get('resizeApply').disabled,false);assert.equal(get('resizeTotal').textContent,'4 m³');assert.equal(get('resizeChange').textContent,'—');
    await c.applyResizePanel({preventDefault(){}});assert.equal(writes.length,1);assert.equal(writes[0].racks[0].heightCm,100);assert.equal(old.heightCm,null);assert.equal(get('resizePanel').hidden,true);
});
test('Cancel on unconfigured rack leaves data untouched; insufficient height for known goods blocks Apply',()=>{
    const old={...rack,lengthCm:null,widthCm:null,heightCm:null};
    const goods=[{id:'G1',name:'Box',lengthCm:100,widthCm:80,heightCm:50}];const locations=[{rackId:old.id,goodsId:'G1',level:1,qty:1}];
    const {c,get,writes}=mockPanel(old,goods,locations);c.openResizePanel();get('resizeHeight').value='.1';get('resizeHeight').oninput();
    assert.equal(get('resizeApply').disabled,true);assert.match(get('resizeWarning').textContent,/does not fit/);c.closeResizePanel();assert.equal(writes.length,0);assert.equal(old.heightCm,null);assert.equal(get('resizePanel').hidden,true);
});
test('Panel position respects the visible part of an embedded iframe',()=>{
    const {c,get}=mockPanel();c.window.frameElement={getBoundingClientRect:()=>({left:200,top:-600})};c.window.parent={innerWidth:1000,innerHeight:800};c.window.innerHeight=2000;
    c.placeResizePanel(100,200);assert.equal(get('resizePanel').style.top,'604px');assert.equal(get('resizePanel').style.maxHeight,'792px');
});
