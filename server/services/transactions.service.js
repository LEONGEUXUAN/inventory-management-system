// Stock Transactions & Analytic Reports API logic.
// Serializes inventory mutations with Goods and Warehouse via id_sequence locks.
const crypto = require('node:crypto');
const policy = require('../../public/stockroom/shared/classification');
const { tx, query, fail } = require('./goods.service');

const TX_TYPES = ['Stock-in', 'Stock-out', 'Transfer'];
const REPORT_TYPES = ['Stock Movement Summary', 'Inventory Stock & Alerts', 'Warehouse Rack Utilization'];
const SETUP_HINT = ' Initialize ims_integration using SQL files 01–04.';
const TX_ID_PATTERN = /^T\d{3,9}$/;
const REP_ID_PATTERN = /^RP\d{3,9}$/;

function setupError(e) {
    const code = e && e.code;
    if (code === 'ER_NO_SUCH_TABLE') return Object.assign(new Error('Transaction/Report tables not found.' + SETUP_HINT), { status: 503 });
    if (code === 'ER_TABLEACCESS_DENIED_ERROR') return Object.assign(new Error('Database account cannot access transaction/report tables.' + SETUP_HINT), { status: 503 });
    return e;
}

function transactionRecord(r) {
    const rec = {
        id: r.transaction_id,
        origin: r.origin || 'Transaction',
        editable: (r.origin || 'Transaction') === 'Transaction' && !Number(r.rated),
        goodsId: r.goods_id,
        goodsName: r.goods_name || r.goods_id,
        goodsUnit: r.goods_unit || 'Unit',
        recordedBy: r.recorded_by,
        type: r.transaction_type,
        qty: Number(r.qty),
        source: r.from_rack_id ? { rackId: r.from_rack_id, level: Number(r.from_level_no) } : null,
        destination: r.to_rack_id ? { rackId: r.to_rack_id, level: Number(r.to_level_no) } : null,
        remarks: r.remarks || '',
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at)
    };
    rec.version = crypto.createHash('sha256').update(JSON.stringify({
        id: rec.id, goodsId: rec.goodsId, recordedBy: rec.recordedBy, type: rec.type,
        qty: rec.qty, source: rec.source, destination: rec.destination, remarks: rec.remarks
    })).digest('hex');
    return rec;
}

function reportRecord(r) {
    return {
        id: r.report_id,
        generatedBy: r.generated_by,
        reportType: r.report_type,
        sortBy: r.sort_by,
        rowCount: Number(r.row_count),
        generatedAt: r.generated_at instanceof Date ? r.generated_at.toISOString() : String(r.generated_at)
    };
}

function parseLocation(loc, label) {
    if (loc === null || loc === undefined || loc === '') return null;
    if (typeof loc !== 'object' || typeof loc.rackId !== 'string' || !/^R\d{2,9}$/.test(loc.rackId)) {
        fail('Invalid ' + label + ' rack.');
    }
    const level = Number(loc.level);
    if (!Number.isSafeInteger(level) || level < 1 || level > 20) fail('Invalid ' + label + ' level.');
    return { rackId: loc.rackId, level };
}

function validateTransaction(body) {
    if (!body || typeof body !== 'object') fail('Invalid transaction data.');
    const goodsId = typeof body.goodsId === 'string' ? body.goodsId.trim() : '';
    const recordedBy = typeof body.recordedBy === 'string' ? body.recordedBy.trim() : '';
    const type = body.type;
    const qty = Number(body.qty);
    const remarks = typeof body.remarks === 'string' ? body.remarks.trim() : '';
    if (!/^G\d{3,9}$/.test(goodsId)) fail('Select a valid goods item.');
    if (!recordedBy || recordedBy.length > 100) fail('Enter who recorded the transaction (1–100 characters).');
    if (!TX_TYPES.includes(type)) fail('Invalid transaction type.');
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > 999999999) fail('Enter a valid whole-number quantity (1–999,999,999).');
    if (remarks.length > 255) fail('Remarks must be 255 characters or fewer.');

    const source = parseLocation(body.source, 'source');
    const destination = parseLocation(body.destination, 'destination');
    if (type === 'Stock-in' && source) fail('Stock-in transactions cannot have a warehouse source location.');
    if (type === 'Stock-out' && destination) fail('Stock-out transactions cannot have a warehouse destination location.');
    if (type === 'Transfer') {
        if (!source && !destination) fail('Choose a source or destination location for a transfer.');
        if (source && destination && source.rackId === destination.rackId && source.level === destination.level) {
            fail('Source and destination locations must be different.');
        }
    }
    return { goodsId, recordedBy, type, qty, source, destination, remarks: remarks || null };
}

async function adjustLocation(c, goods, loc, deltaQty, actor) {
    const rack = (await query(c, 'SELECT r.*, z.zone_type, z.assigned_type AS zone_assigned_type, z.name AS zone_name, z.storage_type, w.status AS warehouse_status, w.warehouse_id, w.name AS warehouse_name, (SELECT COUNT(*) FROM rack_level l WHERE l.rack_id=r.rack_id) AS levels FROM rack r JOIN zone z ON z.zone_id=r.zone_id JOIN warehouse w ON w.warehouse_id=z.warehouse_id WHERE r.rack_id=?', [loc.rackId]))[0];
    if (!rack || loc.level > Number(rack.levels)) fail('Rack ' + loc.rackId + ' level ' + loc.level + ' does not exist.', 409);

    if (rack.warehouse_status !== 'Active') fail('Location belongs to an inactive warehouse.', 409);
    const existing = (await query(c, 'SELECT qty FROM goods_location WHERE goods_id=? AND rack_id=? AND level_no=? FOR UPDATE', [goods.goods_id, loc.rackId, loc.level]))[0];
    const currentQty = existing ? Number(existing.qty) : 0;
    const nextQty = currentQty + deltaQty;
    if (nextQty < 0) fail('Insufficient stock in ' + loc.rackId + ' L' + loc.level + ' (available: ' + currentQty + ').', 409);

    if (deltaQty > 0) {
        const restriction = policy.restriction(goods.safety_status, {zoneType:rack.zone_type,assignedType:rack.zone_assigned_type,name:rack.zone_name}, {id:rack.rack_id,assignedType:rack.assigned_type});
        if (restriction) fail(restriction,409);
        if (rack.storage_type !== 'Flexible' && rack.storage_type !== rack.location_type) fail('Location storage type does not match its zone.',409);
        if (rack.location_type === 'Floor' && loc.level !== 1) fail('Floor storage has only one level.',409);
        if (goods.length_cm === null || goods.width_cm === null || goods.height_cm === null) {
            fail('Set physical dimensions for ' + goods.name + ' before storing into a rack.', 409);
        }
        if (rack.length_cm === null || rack.width_cm === null || rack.level_height_cm === null) {
            fail('Configure physical dimensions for rack ' + loc.rackId + ' before storing goods.', 409);
        }
        const gd = [goods.length_cm, goods.width_cm, goods.height_cm].map(Number).sort((a, b) => a - b);
        const rd = [rack.length_cm, rack.width_cm, rack.level_height_cm].map(Number).sort((a, b) => a - b);
        if (gd.some((v, i) => v > rd[i])) fail(goods.name + ' dimensions exceed ' + loc.rackId + ' level dimensions.', 409);

        const usage = (await query(c,
            'SELECT COALESCE(SUM(gl.qty * g.length_cm * g.width_cm * g.height_cm), 0) AS used, ' +
            'SUM(CASE WHEN g.length_cm IS NULL OR g.width_cm IS NULL OR g.height_cm IS NULL THEN 1 ELSE 0 END) AS unknown ' +
            'FROM goods_location gl JOIN goods g ON g.goods_id=gl.goods_id WHERE gl.rack_id=? AND gl.level_no=?',
            [loc.rackId, loc.level]
        ))[0];
        if (Number(usage.unknown) > 0) fail(loc.rackId + ' L' + loc.level + ' contains goods with unknown dimensions.', 409);
        const unitVol = gd[0] * gd[1] * gd[2];
        const capVol = rd[0] * rd[1] * rd[2];
        if (Number(usage.used) + unitVol * deltaQty > capVol + 1e-6) {
            fail('Insufficient remaining volume capacity in ' + loc.rackId + ' L' + loc.level + '.', 409);
        }
    }

    if (nextQty === 0) {
        await query(c, 'DELETE FROM goods_location WHERE goods_id=? AND rack_id=? AND level_no=?', [goods.goods_id, loc.rackId, loc.level]);
    } else {
        await query(c,
            'INSERT INTO goods_location (goods_id, rack_id, level_no, qty) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE qty=?',
            [goods.goods_id, loc.rackId, loc.level, nextQty, nextQty]
        );
    }
    const user = (await query(c,'SELECT Username FROM Users WHERE UserID=?',[actor]))[0];
    await query(c,'INSERT INTO warehouse_audit (warehouse_id,warehouse_name,actor_id,actor_name,action,details) VALUES (?,?,?,?,?,?)',[rack.warehouse_id,rack.warehouse_name,actor,user?.Username || actor,'Stock movement',JSON.stringify({goodsId:goods.goods_id,rackId:loc.rackId,level:loc.level,deltaQty,origin:'Transaction'})]);
}

// sign = +1 applies a transaction; sign = -1 reverses it (for updates & deletes).
async function applyStockEffect(c, data, sign, actor = data.recordedBy) {
    const goods = (await query(c, 'SELECT * FROM goods WHERE goods_id=? AND is_active=TRUE FOR UPDATE', [data.goodsId]))[0];
    if (!goods) fail('Goods item ' + data.goodsId + ' not found or inactive.', 404);

    const qty = data.qty * sign;
    if (data.type === 'Stock-in') {
        if (qty < 0 && data.destination) await adjustLocation(c, goods, data.destination, qty, actor);
        const alloc = Number((await query(c, 'SELECT COALESCE(SUM(qty),0) AS s FROM goods_location WHERE goods_id=?', [goods.goods_id]))[0].s);
        const nextTotal = Number(goods.total_qty) + qty;
        if (nextTotal < alloc || nextTotal < 0 || nextTotal > 999999999) {
            fail('Stock adjustment would leave total stock below allocated rack quantity (' + alloc + ').', 409);
        }
        await query(c, 'UPDATE goods SET total_qty=? WHERE goods_id=?', [nextTotal, goods.goods_id]);
        if (qty > 0 && data.destination) await adjustLocation(c, goods, data.destination, qty, actor);
        return;
    }

    if (data.type === 'Stock-out') {
        if (qty > 0) {
            if (data.source) {
                await adjustLocation(c, goods, data.source, -qty, actor);
            } else {
                const alloc = Number((await query(c, 'SELECT COALESCE(SUM(qty),0) AS s FROM goods_location WHERE goods_id=?', [goods.goods_id]))[0].s);
                const unassigned = Number(goods.total_qty) - alloc;
                if (qty > unassigned) fail('Insufficient unassigned stock (available: ' + unassigned + ').', 409);
            }
            const nextTotal = Number(goods.total_qty) - qty;
            if (nextTotal < 0) fail('Insufficient total stock.', 409);
            await query(c, 'UPDATE goods SET total_qty=? WHERE goods_id=?', [nextTotal, goods.goods_id]);
        } else {
            const restore = -qty;
            const nextTotal = Number(goods.total_qty) + restore;
            if (nextTotal > 999999999) fail('Maximum stock limit exceeded.', 409);
            await query(c, 'UPDATE goods SET total_qty=? WHERE goods_id=?', [nextTotal, goods.goods_id]);
            if (data.source) await adjustLocation(c, goods, data.source, restore, actor);
        }
        return;
    }

    // Transfer: total_qty unchanged; move between source and destination.
    const fromLoc = sign > 0 ? data.source : data.destination;
    const toLoc = sign > 0 ? data.destination : data.source;
    const moveQty = Math.abs(qty);
    if (fromLoc) {
        await adjustLocation(c, goods, fromLoc, -moveQty, actor);
    } else {
        const alloc = Number((await query(c, 'SELECT COALESCE(SUM(qty),0) AS s FROM goods_location WHERE goods_id=?', [goods.goods_id]))[0].s);
        const unassigned = Number(goods.total_qty) - alloc;
        if (moveQty > unassigned) fail('Insufficient unassigned stock (available: ' + unassigned + ').', 409);
    }
    if (toLoc) await adjustLocation(c, goods, toLoc, moveQty, actor);
}

async function listTransactions(db) {
    try {
        const [rows] = await db.query(
            'SELECT t.*, g.name AS goods_name, g.unit AS goods_unit, EXISTS(SELECT 1 FROM SupplierEvaluation e WHERE e.TransactionID=t.transaction_id) AS rated ' +
            'FROM stock_transaction t LEFT JOIN goods g ON g.goods_id = t.goods_id ' +
            'ORDER BY t.created_at DESC, t.transaction_id DESC'
        );
        return rows.map(transactionRecord);
    } catch (e) { throw setupError(e); }
}

async function changeTransaction(db, action, id, body, actor) {
    const nextData = action === 'delete' ? null : validateTransaction(body);
    if (action !== 'create' && !TX_ID_PATTERN.test(String(id))) fail('Transaction not found.', 404);
    try {
        return await tx(db, async c => {
            // Consistent lock order: goods sequence -> transaction sequence
            if (!(await query(c, "SELECT next_number FROM id_sequence WHERE entity='goods' FOR UPDATE")).length) {
                fail('Missing goods sequence.', 409);
            }
            const seq = (await query(c, "SELECT next_number FROM id_sequence WHERE entity='transaction' FOR UPDATE"))[0];
            if (!seq) fail('Missing transaction ID sequence.' + SETUP_HINT, 409);

            if (action === 'create') {
                let n = Number(seq.next_number);
                if (!Number.isSafeInteger(n) || n < 1) fail('Invalid transaction sequence.', 409);
                let newId;
                do { newId = 'T' + String(n++).padStart(3, '0'); }
                while ((await query(c, 'SELECT transaction_id FROM stock_transaction WHERE transaction_id=?', [newId])).length);

                await applyStockEffect(c, nextData, 1);
                const supplier = nextData.type === 'Stock-in' ? (await query(c,'SELECT supplier_id FROM goods WHERE goods_id=?',[nextData.goodsId]))[0]?.supplier_id || null : null;
                await query(c,
                    'INSERT INTO stock_transaction (transaction_id, goods_id, recorded_by, transaction_type, qty, from_rack_id, from_level_no, to_rack_id, to_level_no, remarks, supplier_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [newId, nextData.goodsId, nextData.recordedBy, nextData.type, nextData.qty,
                        nextData.source?.rackId || null, nextData.source?.level || null,
                        nextData.destination?.rackId || null, nextData.destination?.level || null, nextData.remarks, supplier]
                );
                await query(c, "UPDATE id_sequence SET next_number=? WHERE entity='transaction'", [n]);
                return { id: newId };
            }

            const oldRow = (await query(c, 'SELECT * FROM stock_transaction WHERE transaction_id=? FOR UPDATE', [id]))[0];
            if (!oldRow) fail('Transaction not found. Refresh the list.', 404);
            const oldRec = transactionRecord(oldRow);
            if (oldRec.editable === false) fail('Protected history cannot be modified or deleted.',409);
            if (body?.version !== oldRec.version) {
                fail('This transaction changed since you opened it. Refresh before editing.', 409);
            }

            if ((await query(c,'SELECT EvaluationID FROM SupplierEvaluation WHERE TransactionID=?',[id])).length) fail('Rated purchase transactions cannot be modified or deleted.',409);
            // Reverse old stock impact first; SQL transaction rolls back automatically if validation fails.
            await applyStockEffect(c, oldRec, -1, actor || oldRec.recordedBy);

            if (action === 'delete') {
                await query(c, 'DELETE FROM stock_transaction WHERE transaction_id=?', [id]);
                return { id };
            }

            await applyStockEffect(c, nextData, 1);
            const supplier = nextData.type !== 'Stock-in' ? null : (oldRec.type==='Stock-in' && oldRec.goodsId===nextData.goodsId ? oldRow.supplier_id : (await query(c,'SELECT supplier_id FROM goods WHERE goods_id=?',[nextData.goodsId]))[0]?.supplier_id || null);
            await query(c,
                'UPDATE stock_transaction SET goods_id=?, recorded_by=?, transaction_type=?, qty=?, from_rack_id=?, from_level_no=?, to_rack_id=?, to_level_no=?, remarks=?, supplier_id=? WHERE transaction_id=?',
                [nextData.goodsId, nextData.recordedBy, nextData.type, nextData.qty,
                    nextData.source?.rackId || null, nextData.source?.level || null,
                    nextData.destination?.rackId || null, nextData.destination?.level || null, nextData.remarks, supplier, id]
            );
            return { id };
        });
    } catch (e) { throw setupError(e); }
}

async function bulkDeleteTransactions(db, items, actor) {
    if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
        fail('Select between 1 and 100 transactions to delete.');
    }
    const requested = new Map();
    for (const item of items) {
        const id = typeof item?.id === 'string' ? item.id.trim() : '';
        if (!TX_ID_PATTERN.test(id)) fail('Invalid transaction ID in selection.');
        if (typeof item?.version !== 'string' || !item.version) fail('Missing version token for ' + id + '.');
        requested.set(id, item.version);
    }

    try {
        return await tx(db, async c => {
            if (!(await query(c, "SELECT next_number FROM id_sequence WHERE entity='goods' FOR UPDATE")).length) {
                fail('Missing goods sequence.', 409);
            }
            if (!(await query(c, "SELECT next_number FROM id_sequence WHERE entity='transaction' FOR UPDATE")).length) {
                fail('Missing transaction ID sequence.' + SETUP_HINT, 409);
            }

            const ids = [...requested.keys()];
            const placeholders = ids.map(() => '?').join(',');
            const rows = await query(
                c,
                `SELECT * FROM stock_transaction WHERE transaction_id IN (${placeholders}) ORDER BY created_at DESC, transaction_id DESC FOR UPDATE`,
                ids
            );
            if (rows.length !== ids.length) {
                fail('One or more selected transactions no longer exist. Refresh the list.', 404);
            }

            // Unwind in reverse chronological order so dependent stock movements revert cleanly
            for (const row of rows) {
                const rec = transactionRecord(row);
                if (rec.editable === false) fail('Protected history cannot be deleted.',409);
                if (requested.get(rec.id) !== rec.version) {
                    fail(`Transaction ${rec.id} changed since you loaded the list. Refresh before deleting.`, 409);
                }
                if ((await query(c,'SELECT EvaluationID FROM SupplierEvaluation WHERE TransactionID=?',[rec.id])).length) fail('Rated purchase transactions cannot be deleted.',409);
                await applyStockEffect(c, rec, -1, actor || rec.recordedBy);
            }

            await query(c, `DELETE FROM stock_transaction WHERE transaction_id IN (${placeholders})`, ids);
            return { deletedIds: rows.map(r => r.transaction_id) };
        });
    } catch (e) { throw setupError(e); }
}

async function generateReport(db, body) {
    const reportType = body?.reportType;
    const sortBy = typeof body?.sortBy === 'string' ? body.sortBy : 'default';
    const generatedBy = typeof body?.generatedBy === 'string' && body.generatedBy.trim() ? body.generatedBy.trim().slice(0, 100) : 'Administrator';
    const fromDate = typeof body?.fromDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.fromDate) ? body.fromDate : null;
    const toDate = typeof body?.toDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.toDate) ? body.toDate : null;
    if (!REPORT_TYPES.includes(reportType)) fail('Select a valid report type.');

    try {
        return await tx(db, async c => {
            let rows = [];
            let summary = {};

            if (reportType === 'Stock Movement Summary') {
                const where = [];
                const args = [];
                if (fromDate) { where.push('DATE(t.created_at) >= ?'); args.push(fromDate); }
                if (toDate) { where.push('DATE(t.created_at) <= ?'); args.push(toDate); }
                const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
                const txRows = await query(c,
                    `SELECT t.*, g.name AS goods_name, g.category, g.unit AS goods_unit FROM stock_transaction t LEFT JOIN goods g ON g.goods_id=t.goods_id ${clause} ORDER BY t.created_at DESC, t.transaction_id DESC`,
                    args
                );
                let totalIn = 0, totalOut = 0, totalTransfers = 0;
                for (const r of txRows) {
                    const q = Number(r.qty);
                    if (r.transaction_type === 'Stock-in') totalIn += q;
                    else if (r.transaction_type === 'Stock-out') totalOut += q;
                    else totalTransfers += q;
                }
                rows = txRows.map(r => ({
                    id: r.transaction_id,
                    origin: r.origin,
                    date: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
                    type: r.transaction_type,
                    goodsId: r.goods_id,
                    goodsName: r.goods_name || r.goods_id,
                    category: r.category || '—',
                    qty: Number(r.qty),
                    unit: r.goods_unit || 'Unit',
                    from: r.from_rack_id ? `${r.from_rack_id} L${r.from_level_no}` : 'Unassigned',
                    to: r.to_rack_id ? `${r.to_rack_id} L${r.to_level_no}` : 'Unassigned',
                    recordedBy: r.recorded_by,
                    remarks: r.remarks || ''
                }));
                if (sortBy === 'qty_desc') rows.sort((a, b) => b.qty - a.qty);
                else if (sortBy === 'qty_asc') rows.sort((a, b) => a.qty - b.qty);
                else if (sortBy === 'name_asc') rows.sort((a, b) => a.goodsName.localeCompare(b.goodsName));
                else if (sortBy === 'type_asc') rows.sort((a, b) => a.type.localeCompare(b.type));

                summary = {
                    metrics: [
                        { label: 'Total transactions', value: rows.length },
                        { label: 'Total Stock-in units', value: totalIn },
                        { label: 'Total Stock-out units', value: totalOut },
                        { label: 'Net stock change', value: (totalIn - totalOut >= 0 ? '+' : '') + (totalIn - totalOut) }
                    ],
                    breakdown: [
                        { label: 'Stock-in units', value: totalIn },
                        { label: 'Stock-out units', value: totalOut },
                        { label: 'Transfer units', value: totalTransfers }
                    ]
                };
            } else if (reportType === 'Inventory Stock & Alerts') {
                const stockRows = await query(c, 'SELECT * FROM v_goods_stock WHERE is_active=TRUE ORDER BY name ASC');
                rows = stockRows.map(r => ({
                    goodsId: r.goods_id,
                    goodsName: r.name,
                    category: r.category,
                    totalQty: Number(r.total_qty),
                    allocatedQty: Number(r.allocated_qty),
                    unassignedQty: Number(r.unassigned_qty),
                    unit: r.unit,
                    safetyStatus: r.safety_status,
                    stockStatus: r.stock_status,
                    threshold: r.low_stock_threshold === null ? null : Number(r.low_stock_threshold)
                }));
                if (sortBy === 'qty_desc') rows.sort((a, b) => b.totalQty - a.totalQty);
                else if (sortBy === 'qty_asc') rows.sort((a, b) => a.totalQty - b.totalQty);
                else if (sortBy === 'unassigned_desc') rows.sort((a, b) => b.unassignedQty - a.unassignedQty);
                else if (sortBy === 'status_asc') rows.sort((a, b) => a.stockStatus.localeCompare(b.stockStatus));

                const totalUnits = rows.reduce((s, r) => s + r.totalQty, 0);
                const lowOrOut = rows.filter(r => r.stockStatus !== 'In stock').length;
                const unassignedItems = rows.filter(r => r.unassignedQty > 0).length;
                const byCategory = new Map();
                for (const r of rows) byCategory.set(r.category, (byCategory.get(r.category) || 0) + r.totalQty);

                summary = {
                    metrics: [
                        { label: 'Active goods types', value: rows.length },
                        { label: 'Total stock units', value: totalUnits },
                        { label: 'Low / Out of stock', value: lowOrOut },
                        { label: 'Items w/ unassigned', value: unassignedItems }
                    ],
                    breakdown: [...byCategory.entries()].map(([label, value]) => ({ label, value }))
                };
            } else {
                // Warehouse Rack Utilization
                const rackRows = await query(c,
                    'SELECT r.rack_id, z.name AS zone_name, ' +
                    'COUNT(rl.level_no) AS levels, ' +
                    'SUM(r.length_cm * r.width_cm * r.level_height_cm) AS total_cap_cm3, ' +
                    'COALESCE(SUM(u.known_used_cm3), 0) AS used_cm3, ' +
                    'COALESCE(SUM(u.unknown_goods), 0) AS unknown_goods ' +
                    'FROM rack r JOIN zone z ON z.zone_id=r.zone_id ' +
                    'JOIN warehouse w ON w.warehouse_id=z.warehouse_id AND w.status=\'Active\' ' +
                    'JOIN rack_level rl ON rl.rack_id=r.rack_id ' +
                    'LEFT JOIN v_level_usage u ON u.rack_id=rl.rack_id AND u.level_no=rl.level_no ' +
                    'GROUP BY r.rack_id, z.name ORDER BY r.rack_id ASC'
                );
                rows = rackRows.map(r => {
                    const cap = r.total_cap_cm3 === null ? null : Number(r.total_cap_cm3);
                    const used = Number(r.used_cm3);
                    const pct = cap && cap > 0 ? Number(((used / cap) * 100).toFixed(1)) : null;
                    return {
                        rackId: r.rack_id,
                        zoneName: r.zone_name,
                        levels: Number(r.levels),
                        capacityM3: cap === null ? null : Number((cap / 1e6).toFixed(4)),
                        usedM3: Number((used / 1e6).toFixed(4)),
                        utilizationPct: pct,
                        unknownGoods: Number(r.unknown_goods)
                    };
                });
                if (sortBy === 'util_desc') rows.sort((a, b) => (b.utilizationPct ?? -1) - (a.utilizationPct ?? -1));
                else if (sortBy === 'util_asc') rows.sort((a, b) => (a.utilizationPct ?? 999) - (b.utilizationPct ?? 999));
                else if (sortBy === 'zone_asc') rows.sort((a, b) => a.zoneName.localeCompare(b.zoneName) || a.rackId.localeCompare(b.rackId));

                const measured = rows.filter(r => r.utilizationPct !== null);
                const avgUtil = measured.length ? (measured.reduce((s, r) => s + r.utilizationPct, 0) / measured.length).toFixed(1) + '%' : 'N/A';
                const nearFull = measured.filter(r => r.utilizationPct >= 85).length;

                summary = {
                    metrics: [
                        { label: 'Total racks', value: rows.length },
                        { label: 'Measured racks', value: measured.length },
                        { label: 'Avg utilization', value: avgUtil },
                        { label: 'Racks ≥ 85% full', value: nearFull }
                    ],
                    breakdown: measured.slice(0, 8).map(r => ({ label: `${r.rackId} (${r.zoneName})`, value: r.utilizationPct, unit: '%' }))
                };
            }

            // Log generated report record (Report Table)
            const seq = (await query(c, "SELECT next_number FROM id_sequence WHERE entity='report' FOR UPDATE"))[0];
            if (!seq) fail('Missing report ID sequence.' + SETUP_HINT, 409);
            let n = Number(seq.next_number);
            let reportId;
            do { reportId = 'RP' + String(n++).padStart(3, '0'); }
            while ((await query(c, 'SELECT report_id FROM report_log WHERE report_id=?', [reportId])).length);

            await query(c,
                'INSERT INTO report_log (report_id, generated_by, report_type, sort_by, row_count) VALUES (?, ?, ?, ?, ?)',
                [reportId, generatedBy, reportType, sortBy, rows.length]
            );
            await query(c, "UPDATE id_sequence SET next_number=? WHERE entity='report'", [n]);

            return {
                report: { id: reportId, reportType, sortBy, generatedBy, rowCount: rows.length, generatedAt: new Date().toISOString() },
                summary,
                rows
            };
        });
    } catch (e) { throw setupError(e); }
}

async function listReports(db) {
    try {
        const [rows] = await db.query('SELECT * FROM report_log ORDER BY generated_at DESC, report_id DESC LIMIT 50');
        return rows.map(reportRecord);
    } catch (e) { throw setupError(e); }
}

async function deleteReport(db, id) {
    if (!REP_ID_PATTERN.test(String(id))) fail('Report log not found.', 404);
    try {
        const [res] = await db.execute('DELETE FROM report_log WHERE report_id=?', [id]);
        if (!res.affectedRows) fail('Report log not found.', 404);
        return { id };
    } catch (e) { throw setupError(e); }
}

module.exports = { listTransactions, changeTransaction, bulkDeleteTransactions, generateReport, listReports, deleteReport };
