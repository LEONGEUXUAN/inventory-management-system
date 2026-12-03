const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const classification=require('../public/stockroom/shared/classification');
const read=p=>fs.readFileSync(require.resolve('../public/stockroom/'+p),'utf8');
function fixture({configured=false,allowed=false,stored=false}={}){
    const nodes=new Map(),writes=[];
    const get=id=>{if(!nodes.has(id))nodes.set(id,{value:'',options:[],hidden:true,disabled:false,replaceChildren(...options){this.options=options;this.value=options[0]?.value||'';},add(option){if(!this.options.length)this.value=option.value;this.options.push(option);},scrollIntoView(){},focus(){}});return nodes.get(id);};
    const ctx=vm.createContext({get,URLSearchParams,location:{search:''},StockroomClassification:classification,Option:function(text,value){this.text=text;this.value=String(value);},isAdmin:()=>true,requireAdmin:()=>true});
    vm.runInContext(read('shared/database.js'),ctx);vm.runInContext(read('modules/warehouse/warehouse.js'),ctx);
    const run=s=>vm.runInContext(s,ctx);
    ctx.zone={id:'Z10',name:'Zone 10',zoneType:allowed?'Mixed':'General',storageType:'Floor'};
    ctx.rack={id:'R19',zoneId:'Z10',locationType:'Floor',levels:1,assignedType:allowed?'Flammable':'',lengthCm:configured?200:null,widthCm:configured?250:null,heightCm:configured?100:null};
    ctx.items=[{id:'G008',name:'Fuel',status:'Flammable',category:'Other',qty:30,lengthCm:20,widthCm:20,heightCm:45},{id:'G001',name:'Box',status:'Normal',category:'Other',qty:10,lengthCm:20,widthCm:20,heightCm:20}];
    ctx.alloc=stored?[{goodsId:'G008',rackId:'R19',level:1,qty:5,warehouseId:1}]:[];
    ctx.record=(...args)=>writes.push(args);
    run(`warehouseLayout={zones:[zone],racks:[rack]};goodsList=items;goodsLocations=alloc;warehouses=[{id:1,name:'Main warehouse'}];selectedWarehouseId=1;storageReady=true;activeRack='R19'; saveLocationMove=async(...args)=>{record(...args);return false;};`);
    get('rackLevel').value='1';get('rackLocationFilter').value='all';get('rackGoodsSearch').value='G008';
    return {ctx,get,run,writes};
}
test('G008 remains searchable with both incompatible classification and missing floor capacity',async()=>{
    const f=fixture();f.run('refreshRackChoices()');
    assert.equal(f.get('rackGoodsSelect').value,'G008');assert.match(f.get('rackGoodsSelect').options[0].text,/Flammable.*30 unassigned.*Incompatible/);
    assert.match(f.get('rackSearchCount').textContent,/1 matching goods.*0 classification-compatible.*1 incompatible/);
    assert.match(f.get('rackCurrentLocation').textContent,/Unassigned: 30/);
    assert.match(f.get('assignmentClassification').textContent,/Flammable/);assert.equal(f.get('assignmentClassification').hidden,false);
    assert.match(f.get('assignmentCapacity').textContent,/not configured.*maximum stacking height/);
    for(const id of ['rackSave','rackMax','rackSource','rackQuantity'])assert.equal(f.get(id).disabled,true,id);
    assert.equal(f.get('assignmentFindSuitable').hidden,false);assert.equal(f.get('assignmentConfigure').hidden,false);
    await f.run('saveRackAssignment(false)');assert.equal(f.writes.length,0);assert.match(f.get('rackAssignError').textContent,/Flammable/);
});
test('Compatible configured goods can be stored, incompatible goods still cannot even with capacity',()=>{
    const f=fixture({configured:true,allowed:true});f.run('refreshRackChoices()');
    assert.equal(f.get('assignmentClassification').hidden,true);assert.equal(f.get('rackSource').value,'unassigned');assert.equal(f.get('rackSave').disabled,false);
    f.get('rackGoodsSearch').value='G001';f.run('refreshRackChoices()');assert.equal(f.get('rackSave').disabled,true);assert.match(f.get('assignmentClassification').textContent,/only accepts Flammable/);
    f.get('rackGoodsSearch').value='G008';f.run('refreshRackChoices()');assert.equal(f.get('rackSave').disabled,false);assert.equal(f.get('assignmentClassification').hidden,true);
});
test('Compatible goods sort first and no results clear the selected warning',()=>{
    const f=fixture({configured:true});f.get('rackGoodsSearch').value='';f.run('refreshRackChoices()');
    assert.deepEqual(f.get('rackGoodsSelect').options.map(o=>o.value),['G001','G008']);
    f.get('rackGoodsSearch').value='G008';f.run('refreshRackChoices()');f.get('rackGoodsSearch').value='not-found';f.run('refreshRackChoices()');
    assert.equal(f.get('rackGoodsSelect').disabled,true);assert.equal(f.get('assignmentClassification').hidden,true);assert.equal(f.get('assignmentFindSuitable').hidden,true);assert.equal(f.get('rackSave').disabled,true);
});
test('Legacy incompatible stock remains retrievable, not blocked by missing measurements',async()=>{
    const f=fixture({stored:true});f.get('rackLocationFilter').value='current';f.run('retrievingGoods=true;refreshRackChoices()');
    assert.equal(f.get('rackGoodsSelect').value,'G008');assert.equal(f.get('assignmentClassification').hidden,true);assert.equal(f.get('assignmentFindSuitable').hidden,true);assert.equal(f.get('rackRemove').disabled,false);
    await f.run('saveRackAssignment(true)');assert.equal(f.writes.length,1);assert.equal(f.writes[0][2],null);
});
test('Find suitable locations carries selected goods to current warehouse classification filter',()=>{
    const f=fixture();f.run('refreshRackChoices();setRibbonTab=()=>{};refreshRack=()=>{};findAssignmentLocations()');
    assert.equal(f.run('suitableGoodsId'),'G008');assert.equal(f.get('mapGoodsSelect').value,'G008');assert.equal(f.get('zoneMapFilter').value,'Flammable');assert.equal(f.get('warehouseMapView').value,'classification');assert.equal(f.get('storageMapFilter').value,'All');assert.equal(f.get('rackAssignForm').hidden,true);
});
