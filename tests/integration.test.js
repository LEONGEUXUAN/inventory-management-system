const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {changeTransaction} = require('../server/services/transactions.service');
const {recordGoodsChange, recordWarehouseMove} = require('../server/services/inventory-history.service');
const {changeGoods, goodsRecord} = require('../server/stockroom/legacy_goods');

// Simulate SQL writes and rollback; this is not a MySQL engine or an end-to-end DB test.
function fixture({status='Normal', zone='General', warehouse='Active', allocated=0, cap=100, rating=false, oldTx=null, failHistory=false}={}) {
    let data = {total:10, allocated, transactions:[], audit:[], seq:1};
    let saved, commits=0, rollbacks=0;
    const statements=[];
    const goods = {goods_id:'G001', name:'Test item', category:'Hardware', unit:'Piece', safety_status:status, supplier_id:'S001', low_stock_threshold:null, length_cm:10, width_cm:10, height_cm:10, image_data:null};
    const rack = {rack_id:'R01',zone_type:zone,zone_assigned_type:null,zone_name:'Zone A',assigned_type:null,storage_type:'Rack',location_type:'Rack',warehouse_status:warehouse,warehouse_id:1,warehouse_name:'Main warehouse',levels:1,length_cm:cap,width_cm:cap,level_height_cm:cap};
    const c={
        beginTransaction:async()=>{saved=structuredClone(data);},
        commit:async()=>{commits++;},
        rollback:async()=>{rollbacks++;data=saved;},release(){},
        execute:async(sql, args=[])=>{
            statements.push([sql,args]);
            if(sql.startsWith('SELECT next_number'))return [[{next_number:data.seq}]];
            if(sql.startsWith('SELECT transaction_id'))return [[]];
            if(sql.startsWith('SELECT * FROM stock_transaction'))return [[...(oldTx?[oldTx]:[])]];
            if(sql.startsWith('SELECT EvaluationID'))return [rating?[{EvaluationID:'E001'}]:[]];
            if(sql.startsWith('SELECT * FROM goods WHERE'))return [[{...goods,total_qty:data.total}]];
            if(sql.startsWith('SELECT r.*, z.zone_type'))return [[rack]];
            if(sql.startsWith('SELECT qty FROM goods_location'))return [data.allocated?[{qty:data.allocated}]:[]];
            if(sql.startsWith('SELECT COALESCE(SUM(qty)'))return [[{s:data.allocated}]];
            if(sql.startsWith('SELECT COALESCE(SUM(gl.qty'))return [[{used:data.allocated*1000,unknown:0}]];
            if(sql.startsWith('SELECT supplier_id'))return [[{supplier_id:goods.supplier_id}]];
            if(sql.startsWith('SELECT SupplierID'))return [[{SupplierID:'S001'}]];
            if(sql.startsWith('SELECT goods_id FROM goods'))return [[]];
            if(sql.startsWith('SELECT Username'))return [[{Username:'admin'}]];
            if(sql.startsWith('UPDATE goods SET total_qty=')){data.total=args[0];return [{affectedRows:1}];}
            if(sql.startsWith('INSERT INTO goods_location')){data.allocated=args[3];return [{affectedRows:1}];}
            if(sql.startsWith('DELETE FROM goods_location')){data.allocated=0;return [{affectedRows:1}];}
            if(sql.startsWith('INSERT INTO warehouse_audit')){data.audit.push(args);return [{affectedRows:1}];}
            if(sql.startsWith('INSERT INTO stock_transaction')){if(failHistory)throw Error('History insert failed');data.transactions.push(args);return [{affectedRows:1}];}
            if(sql.startsWith('UPDATE id_sequence')){data.seq=args[0];return [{affectedRows:1}];}
            if(sql.startsWith('INSERT INTO goods (')){data.total=args[3];return [{affectedRows:1}];}
            throw Error('Unexpected SQL: '+sql);
        }
    };
    return {c,db:{getConnection:async()=>c},statements,get data(){return data;},get commits(){return commits;},get rollbacks(){return rollbacks;}};
}
const actor={UserID:'U001',Username:'admin',Role:'Admin'};
const stockIn={goodsId:'G001',recordedBy:'U001',type:'Stock-in',qty:5,destination:{rackId:'R01',level:1},remarks:'Purchase'};

test('Stock-in shares the canonical inventory, allocation and supplier order in one commit',async()=>{
    const f=fixture(); await changeTransaction(f.db,'create',null,stockIn);
    assert.equal(f.data.total,15);assert.equal(f.data.allocated,5);assert.equal(f.data.transactions.length,1);assert.equal(f.data.transactions[0].at(-1),'S001');assert.equal(f.data.audit.length,1);assert.equal(f.commits,1);
    assert.equal(f.statements.filter(([s])=>s.startsWith('INSERT INTO StockTransaction')).length,0);
});
test('Flammable stock-in into General zone is rejected and total stock rolls back',async()=>{
    const f=fixture({status:'Flammable'});await assert.rejects(changeTransaction(f.db,'create',null,stockIn),/mixed or designated/);assert.equal(f.data.total,10);assert.equal(f.data.allocated,0);assert.equal(f.rollbacks,1);
});
test('Stock-in into archived warehouse or insufficient volume is rejected atomically',async()=>{
    for(const options of [{warehouse:'Archived'},{cap:10}]){const f=fixture(options);await assert.rejects(changeTransaction(f.db,'create',null,stockIn),{status:409});assert.equal(f.data.total,10);assert.equal(f.data.allocated,0);assert.equal(f.rollbacks,1);}
});
test('Transfer conserves total inventory',async()=>{const f=fixture();await changeTransaction(f.db,'create',null,{...stockIn,type:'Transfer'});assert.equal(f.data.total,10);assert.equal(f.data.allocated,5);assert.equal(f.data.transactions[0].at(-1),null);});
test('Goods creation records opening stock; history failure rolls back goods creation',async()=>{
    const body={name:'Test item',category:'Hardware',qty:5,unit:'Piece',status:'Normal',supplierId:'S001',lowStockThreshold:null,lengthCm:10,widthCm:10,heightCm:10,image:''};
    const good=fixture();await changeGoods(good.db,'create',null,body,actor,recordGoodsChange);assert.equal(good.data.total,5);assert.equal(good.data.transactions[0][3],'Goods');assert.equal(good.data.transactions[0][4],'Stock-in');
    const f=fixture({failHistory:true});await assert.rejects(changeGoods(f.db,'create',null,body,actor,recordGoodsChange),/History insert failed/);assert.equal(f.data.total,10);assert.equal(f.rollbacks,1);
});
test('Warehouse history append does not apply stock twice',async()=>{const f=fixture({allocated:5});await recordWarehouseMove(f.c,actor,{goodsId:'G001',qty:2,source:null,destination:{rackId:'R01',level:1}});assert.equal(f.data.total,10);assert.equal(f.data.allocated,5);assert.equal(f.data.transactions[0][3],'Warehouse');assert.equal(f.data.transactions[0][4],'Transfer');});
test('Automatic history cannot be edited/deleted through Transaction',async()=>{const f=fixture({oldTx:{transaction_id:'T001',goods_id:'G001',recorded_by:'U001',origin:'Warehouse',transaction_type:'Transfer',qty:1,created_at:new Date()}});await assert.rejects(changeTransaction(f.db,'delete','T001',{}),/Protected history/);assert.equal(f.rollbacks,1);});
test('One canonical schema, one connection pool, no old goods write endpoints',()=>{
    const root=path.join(__dirname,'..');const read=p=>fs.readFileSync(path.join(root,p),'utf8');
    const schema=['01_create_database.sql','goods_warehouse/02_goods_management.sql','goods_warehouse/03_warehouse_management.sql','04_transactions_reports_feedback.sql'].map(x=>read('database/'+x)).join('\n');
    const tables=[...schema.matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\s+(\w+)/gi)].map(m=>m[1].toLowerCase());assert.equal(tables.length,new Set(tables).size);assert.ok(!tables.includes('stocktransaction'));assert.ok(!tables.includes('goodslocation'));assert.ok(!tables.includes('app_user'));
    for(const match of schema.matchAll(/REFERENCES\s+(\w+)\s*\(/gi))assert.ok(tables.includes(match[1].toLowerCase()),match[1]);
    assert.match(read('server/stockroom/db.js'),/require\("\.\.\/config\/db"\)/);assert.match(read('server/app.js'),/\/api\/stockroom/);assert.doesNotMatch(read('server/app.js'),/goods\.routes|warehouse\.routes/);
});
