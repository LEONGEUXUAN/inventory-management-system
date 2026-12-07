// All mutations share the goods sequence lock with Goods Management.
const {readSnapshot,tx,query,fail}=require('./goods.service');
const CELL=20;
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const dimKeys=['lengthCm','widthCm','heightCm'];
const measured=o=>dimKeys.every(k=>typeof o[k]==='number'&&Number.isFinite(o[k])&&o[k]>=0.1&&o[k]<=100000);
const volume=o=>o.lengthCm*o.widthCm*o.heightCm;
const fits=(g,r)=>{const a=dimKeys.map(k=>g[k]).sort((a,b)=>a-b),b=dimKeys.map(k=>r[k]).sort((a,b)=>a-b);return a.every((v,i)=>v<=b[i]);};
const inside=(a,b,margin=0)=>a.x>=b.x&&a.y>=b.y+margin&&a.x+a.w<=b.x+b.w&&a.y+a.h<=b.y+b.h;
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
const same=(a,b)=>a&&b&&a.rackId===b.rackId&&a.level===b.level;
async function lock(c){if(!(await query(c,"SELECT next_number FROM id_sequence WHERE entity='goods' FOR UPDATE")).length)fail('Missing goods sequence.',409);}
function validateLayout(input,old){
    if(!input||!Array.isArray(input.zones)||!Array.isArray(input.racks)||input.zones.length>1200||input.racks.length>3600)fail('Invalid layout.');
    const m=input.mapSettings;
    if(!m||!int(m.columns,4,120)||!int(m.rows,3,120)||typeof m.cellMetres!=='number'||m.cellMetres<0.1||m.cellMetres>5||Math.abs(m.cellMetres*100-Math.round(m.cellMetres*100))>1e-7||!Number.isFinite(m.cellMetres))fail('Invalid warehouse size.');
    const bounds={x:0,y:0,w:m.columns*CELL,h:m.rows*CELL};
    const ids=new Set(),names=new Set();
    function geometry(o,kind,minW,minH){
        if(!o||typeof o.id!=='string'||!(kind==='Z'?/^Z[1-9]\d{0,8}$/:/^R\d{2,9}$/).test(o.id)||Number(o.id.slice(1))<1||ids.has(o.id)||!int(o.x,0,2400)||!int(o.y,0,2400)||!int(o.w,minW,2400)||!int(o.h,minH,2400)||!inside(o,bounds))fail('Invalid '+kind+' geometry or ID.');
        ids.add(o.id);return {id:o.id,x:o.x,y:o.y,w:o.w,h:o.h};
    }
    const zones=input.zones.map(o=>{
        const z=geometry(o,'Z',80,60);
        if(typeof o.name!=='string'||!o.name.trim()||o.name.trim().length>100||names.has(o.name.trim().toLowerCase()))fail('Invalid or duplicate zone name.');
        names.add(o.name.trim().toLowerCase());return {...z,name:o.name.trim()};
    });
    const racks=input.racks.map(o=>{
        const r=geometry(o,'R',40,40),z=zones.find(z=>z.id===o.zoneId);
        if(!z||!inside(r,z,CELL)||!int(o.levels,1,20))fail('Rack must fit its zone and have 1–20 levels.');
        if(!dimKeys.every(k=>o[k]==null)&&!measured(o))fail('Invalid physical rack dimensions.');
        const dims=dimKeys.map(k=>o[k]==null?null:Number(o[k].toFixed(8)));
        return {...r,zoneId:o.zoneId,levels:o.levels,lengthCm:dims[0],widthCm:dims[1],heightCm:dims[2]};
    });
    for(const items of [zones,racks]) for(let i=0;i<items.length;i++) for(let j=i+1;j<items.length;j++)if(overlap(items[i],items[j]))fail('Objects cannot overlap.');
    function nextId(key,items){const n=input[key];if(!int(n,old[key],1000000000)||items.some(o=>Number(o.id.slice(1))>=n))fail('Invalid ID sequence.');return n;}
    return {zones,racks,nextZone:nextId('nextZone',zones),nextRack:nextId('nextRack',racks),mapSettings:{columns:m.columns,rows:m.rows,cellMetres:m.cellMetres}};
}
function validateOccupancy(next,data){
    for(const a of data.locations){
        const rack=next.racks.find(r=>r.id===a.rackId);
        if(!rack||a.level>rack.levels)fail('Cannot remove an occupied rack or level.',409);
        const previous=data.layout.racks.find(r=>r.id===rack.id);
        // Existing unknown dimensions are allowed, but measured racks with goods cannot become unknown.
        if(!measured(rack)&&previous&&measured(previous))fail('Cannot clear dimensions of an occupied rack.',409);
        const g=data.goods.find(g=>g.id===a.goodsId);
        if(measured(rack)&&g&&measured(g)&&!fits(g,rack))fail('Goods do not fit '+rack.id+' level '+a.level+'.',409);
    }
    const totals=new Map();
    for(const a of data.locations){const g=data.goods.find(g=>g.id===a.goodsId);if(g&&measured(g)){const k=a.rackId+':'+a.level;totals.set(k,(totals.get(k)||0)+volume(g)*a.qty);}}
    for(const r of next.racks)if(measured(r))for(let l=1;l<=r.levels;l++)if((totals.get(r.id+':'+l)||0)>volume(r)+1e-6)fail('Insufficient known volume in '+r.id+' level '+l+'.',409);
}
async function changeLayout(db,body){return tx(db,async c=>{
    await lock(c);
    const data=await readSnapshot(c),old=data.layout;
    if(body?.version!==old.version)fail('Layout changed. Finish editing, refresh, and try again.',409);
    const next=validateLayout(body.layout,old);validateOccupancy(next,data);
    const wh=(await query(c,'SELECT warehouse_id FROM warehouse'))[0].warehouse_id;
    const m=next.mapSettings;
    await query(c,'UPDATE warehouse SET grid_columns=?,grid_rows=?,cell_metres=? WHERE warehouse_id=?',[m.columns,m.rows,m.cellMetres,wh]);
    for(const z of next.zones){
        if(old.zones.some(o=>o.id===z.id))await query(c,'UPDATE zone SET name=?,map_x=?,map_y=?,map_width=?,map_height=? WHERE zone_id=?',[z.name,z.x,z.y,z.w,z.h,z.id]);
        else await query(c,'INSERT INTO zone (zone_id,warehouse_id,name,map_x,map_y,map_width,map_height) VALUES (?,?,?,?,?,?,?)',[z.id,wh,z.name,z.x,z.y,z.w,z.h]);
    }
    for(const r of next.racks){
        const prior=old.racks.find(o=>o.id===r.id),values=[r.zoneId,r.x,r.y,r.w,r.h,r.lengthCm,r.widthCm,r.heightCm];
        if(prior)await query(c,'UPDATE rack SET zone_id=?,map_x=?,map_y=?,map_width=?,map_height=?,length_cm=?,width_cm=?,level_height_cm=? WHERE rack_id=?',[...values,r.id]);
        else await query(c,'INSERT INTO rack (zone_id,map_x,map_y,map_width,map_height,length_cm,width_cm,level_height_cm,rack_id) VALUES (?,?,?,?,?,?,?,?,?)',[...values,r.id]);
        for(let l=(prior?.levels||0)+1;l<=r.levels;l++)await query(c,'INSERT INTO rack_level (rack_id,level_no) VALUES (?,?)',[r.id,l]);
        if(prior&&r.levels<prior.levels)await query(c,'DELETE FROM rack_level WHERE rack_id=? AND level_no>?',[r.id,r.levels]);
    }
    for(const r of old.racks.filter(o=>!next.racks.some(n=>n.id===o.id))){await query(c,'DELETE FROM rack_level WHERE rack_id=?',[r.id]);await query(c,'DELETE FROM rack WHERE rack_id=?',[r.id]);}
    for(const z of old.zones.filter(o=>!next.zones.some(n=>n.id===o.id)))await query(c,'DELETE FROM zone WHERE zone_id=?',[z.id]);
    await query(c,"UPDATE id_sequence SET next_number=? WHERE entity='zone'",[next.nextZone]);
    await query(c,"UPDATE id_sequence SET next_number=? WHERE entity='rack'",[next.nextRack]);
    return readSnapshot(c);
});}
function planMove(data,body){
    if(!body||!int(body.qty,1,999999999))fail('Enter a positive whole-number quantity.');
    const g=data.goods.find(g=>g.id===body.goodsId);
    if(!g||g.version!==body.goodsVersion||data.layout.version!==body.layoutVersion)fail('Goods or layout changed. Close the form, refresh and try again.',409);
    const {source,destination,qty}=body;
    function check(p){if(p===null)return;const r=p&&data.layout.racks.find(r=>r.id===p.rackId);if(!r||!int(p.level,1,r.levels))fail('Invalid storage location.',409);}
    check(source);check(destination);
    if((!source&&!destination)||same(source,destination))fail('Choose a different storage location.');
    const locations=data.locations.filter(a=>a.goodsId===g.id),at=p=>locations.find(a=>same(a,p))?.qty||0;
    const available=source?at(source):g.qty-locations.reduce((s,a)=>s+a.qty,0),destQty=destination?at(destination):0;
    if(available!==body.sourceAvailable||destQty!==body.destinationQty)fail('Storage quantities changed. Close the form and refresh.',409);
    if(qty>available)fail('Insufficient source quantity.',409);
    if(destination){
        const r=data.layout.racks.find(r=>r.id===destination.rackId);
        if(!measured(g)||!measured(r)||!fits(g,r))fail('Set valid goods and rack dimensions; goods must fit.',409);
        let used=0;
        for(const a of data.locations.filter(a=>same(a,destination))){const stored=data.goods.find(g=>g.id===a.goodsId);if(!stored||!measured(stored))fail('Some stored goods have unknown dimensions.',409);used+=volume(stored)*a.qty;}
        if(used+volume(g)*qty>volume(r)+1e-6)fail('Insufficient remaining rack capacity.',409);
    }
    return {sourceQty:available-qty,destQty:destQty+qty};
}
async function moveGoods(db,body){return tx(db,async c=>{
    await lock(c);const data=await readSnapshot(c),plan=planMove(data,body);
    const {goodsId,source,destination,qty}=body;
    if(source){if(plan.sourceQty===0)await query(c,'DELETE FROM goods_location WHERE goods_id=? AND rack_id=? AND level_no=?',[goodsId,source.rackId,source.level]);else await query(c,'UPDATE goods_location SET qty=? WHERE goods_id=? AND rack_id=? AND level_no=?',[plan.sourceQty,goodsId,source.rackId,source.level]);}
    if(destination)await query(c,'INSERT INTO goods_location (goods_id,rack_id,level_no,qty) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE qty=?',[goodsId,destination.rackId,destination.level,plan.destQty,plan.destQty]);
    const txSeq=(await query(c,"SELECT next_number FROM id_sequence WHERE entity='transaction' FOR UPDATE"))[0];
    if(txSeq){
        let n=Number(txSeq.next_number),txId;
        do{txId='T'+String(n++).padStart(3,'0');}while((await query(c,'SELECT transaction_id FROM stock_transaction WHERE transaction_id=?',[txId])).length);
        await query(c,'INSERT INTO stock_transaction (transaction_id,goods_id,recorded_by,transaction_type,qty,from_rack_id,from_level_no,to_rack_id,to_level_no,remarks) VALUES (?,?,?,?,?,?,?,?,?,?)',[txId,goodsId,'Warehouse Layout','Transfer',qty,source?.rackId||null,source?.level||null,destination?.rackId||null,destination?.level||null,'Recorded from Warehouse Layout']);
        await query(c,"UPDATE id_sequence SET next_number=? WHERE entity='transaction'",[n]);
    }
    return readSnapshot(c);
});}
module.exports={changeLayout,moveGoods,validateLayout,validateOccupancy,planMove};
