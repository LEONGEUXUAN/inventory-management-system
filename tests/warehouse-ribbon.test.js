const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../public/stockroom/modules/warehouse/warehouse.js'),'utf8');
function setup(role){
 const nodes=new Map();
 const get=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true,value:'',checked:false,disabled:false,setAttribute(){},focus(){},scrollIntoView(){},classList:{toggle(){}}});return nodes.get(id);};
 const tabs=['warehouse','layout','properties','classification','find','view'].map(t=>({dataset:{ribbonTab:t},hidden:false,setAttribute(){},hasAttribute(a){return a==='data-planning-tab'&&['warehouse','layout','properties'].includes(t)||a==='data-storage-tab'&&t==='find'||a==='data-system-admin-only'&&t==='warehouse';}}));
 const panels=tabs.map(t=>({dataset:{ribbonPanel:t.dataset.ribbonTab},hidden:false}));
 get('warehouseRibbon').querySelectorAll=q=>q.includes('panel')?panels:tabs;
 const ctx=vm.createContext({get,StockroomClassification:{TYPES:[]},isSystemAdmin:()=>role==='Admin',warehouseLayout:{zones:[],racks:[]},warehouseWritePending:false,storageReady:true});
 vm.runInContext(fs.readFileSync(require.resolve('../public/stockroom/modules/warehouse/editor-tools.js'),'utf8'),ctx);vm.runInContext(source,ctx);return {ctx,get,tabs,panels,run:s=>vm.runInContext(s,ctx)};
}
test('Warehouse tools only visible in Admin editing mode',()=>{for(const role of ['Admin','Manager','Staff']){const f=setup(role);f.run("setRibbonTab('warehouse')");assert.equal(f.tabs[0].hidden,true);f.run("layoutEditing=true;setRibbonTab('warehouse')");assert.equal(f.tabs[0].hidden,role!=='Admin');assert.equal(f.panels[0].hidden,role!=='Admin');assert.equal(f.get('deleteWarehouse').disabled,role!=='Admin');}});
test('Archive needs exact name without password',()=>{const f=setup('Admin');f.run("layoutEditing=true;startWarehouseAction({id:2,name:'Office',historyUnknown:true},'archive')");assert.equal(f.get('warehouseLegacyWarning').hidden,true);assert.equal(f.get('warehousePasswordLabel').hidden,true);assert.equal(f.get('warehouseActionSubmit').disabled,true);f.get('warehouseActionInput').value='Office';f.run('updateWarehouseActionConfirm()');assert.equal(f.get('warehouseActionSubmit').disabled,false);});
test('Permanent deletion requires exact name, password and legacy acknowledgement',()=>{const f=setup('Admin');f.run("layoutEditing=true;startWarehouseAction({id:2,name:'Office',historyUnknown:true},'delete')");assert.equal(f.get('warehouseLegacyWarning').hidden,false);assert.equal(f.get('warehousePasswordLabel').hidden,false);f.get('warehouseActionInput').value='Office';f.get('warehouseLegacyAck').checked=true;f.run('updateWarehouseActionConfirm()');assert.equal(f.get('warehouseActionSubmit').disabled,true);f.get('warehousePassword').value='test';f.run('updateWarehouseActionConfirm()');assert.equal(f.get('warehouseActionSubmit').disabled,false);f.run('closeWarehouseManagement(false)');assert.equal(f.get('warehousePassword').value,'');});

function switchFixture(role='Admin') {
 const f=setup(role); let navigated=null,accepted=true;
 Object.assign(f.ctx,{URL,location:{href:'http://localhost:3000/stockroom/?embed=warehouse&warehouseId=1',replace(url){navigated=new URL(url);}},window:{confirm(){return accepted;}},selectedWarehouseId:1,isAdmin:()=>role!=='Staff',closeDrawer(){}});
 // Unrelated assignment DOM is not needed for the warehouse navigation test.
 f.run('closeRackAssignment=()=>{};layoutEditing=true;selectedObject={kind:"zone",id:"Z1"};undoLayouts.push({});redoLayouts.push({});');
 return {...f,navigated:()=>navigated,accept:v=>{accepted=v;}};
}
test('Warehouse selector remains enabled in planning mode',()=>{
 const f=switchFixture();f.run('updateRibbon()');assert.equal(f.get('warehouseSelector').disabled,false);
 f.ctx.warehouseWritePending=true;f.run('updateRibbon()');assert.equal(f.get('warehouseSelector').disabled,true);
});
test('Switching from planning mode preserves edit preference but clears selection and history',async()=>{
 const f=switchFixture();await f.run("switchWarehouse(2,'',true)");assert.equal(f.navigated().searchParams.get('warehouseId'),'2');assert.equal(f.navigated().searchParams.get('resumeEdit'),'1');assert.equal(f.run('selectedObject'),null);assert.equal(f.run('undoLayouts.length+redoLayouts.length'),0);
});
test('Pending write, active drag, or cancelling an open form prevents switching',async()=>{
 const f=switchFixture();f.ctx.warehouseWritePending=true;await f.run("switchWarehouse(2,'',true)");assert.equal(f.navigated(),null);assert.equal(f.get('warehouseSelector').value,'1');
 f.ctx.warehouseWritePending=false;f.run('drag={}');await f.run("switchWarehouse(2,'',true)");assert.equal(f.navigated(),null);
 f.run('drag=null');f.get('layoutProperties').hidden=false;f.accept(false);await f.run("switchWarehouse(2,'',true)");assert.equal(f.navigated(),null);assert.equal(f.run('undoLayouts.length'),1);
});
test('Storage mode switch does not request editing; Staff cannot resume planning mode',async()=>{
 const f=switchFixture('Staff');await f.run("switchWarehouse(2,'',true)");assert.equal(f.navigated(),null);
 f.run('layoutEditing=false');await f.run("switchWarehouse(2,'',true)");assert.equal(f.navigated().searchParams.has('resumeEdit'),false);
});

test('Delete action displays reason for occupied, protected, historical and nonempty layouts',()=>{const f=setup('Admin');assert.match(f.run('warehouseDeleteReason({occupied:true},false)'),/goods/);assert.match(f.run('warehouseDeleteReason({},true)'),/active/);assert.match(f.run('warehouseDeleteReason({hasStockHistory:true},false)'),/history/);assert.match(f.run('warehouseDeleteReason({hasLayout:true},false)'),/Clear all/);assert.equal(f.run('warehouseDeleteReason({canDelete:true},false)'),'');});
