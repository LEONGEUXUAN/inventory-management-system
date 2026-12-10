// Append immutable records for changes already applied by Goods/Warehouse.
// The caller holds the goods sequence lock and owns the SQL transaction.
const {query, fail} = require('../stockroom/legacy_goods');

async function appendHistory(c, actor, data) {
    if (!actor?.UserID) fail('A signed-in operator is required.',401);
    const seq = (await query(c,"SELECT next_number FROM id_sequence WHERE entity='transaction' FOR UPDATE"))[0];
    if (!seq) fail('Missing transaction sequence.',409);
    let n = Number(seq.next_number);
    if (!Number.isSafeInteger(n) || n < 1) fail('Invalid transaction sequence.',409);
    let id;
    do {
        id = 'T' + String(n++).padStart(3,'0');
    } while ((await query(c,'SELECT transaction_id FROM stock_transaction WHERE transaction_id=?',[id])).length);
    await query(c,`INSERT INTO stock_transaction
        (transaction_id,goods_id,recorded_by,origin,transaction_type,qty,from_rack_id,from_level_no,to_rack_id,to_level_no,remarks)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [id,data.goodsId,actor.UserID,data.origin,data.type,data.qty,data.source?.rackId || null,data.source?.level || null,data.destination?.rackId || null,data.destination?.level || null,data.remarks]);
    await query(c,"UPDATE id_sequence SET next_number=? WHERE entity='transaction'",[n]);
    return id;
}
async function recordWarehouseMove(c, actor, details) {
    return appendHistory(c,actor,{...details,origin:'Warehouse',type:'Transfer',remarks:'Warehouse allocation movement'});
}
async function recordGoodsChange(c,actor,id,oldQty,newQty) {
    const delta = newQty-oldQty;
    if (!delta) return;
    return appendHistory(c,actor,{goodsId:id,origin:'Goods',type:delta>0?'Stock-in':'Stock-out',qty:Math.abs(delta),remarks:oldQty===0?'Opening stock or manual adjustment':'Manual quantity adjustment'});
}
module.exports = {appendHistory,recordWarehouseMove,recordGoodsChange};
