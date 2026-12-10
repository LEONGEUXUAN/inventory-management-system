const policy = require('../../public/stockroom/shared/classification');
const crypto = require('node:crypto');
const num = n => n === null || n === undefined ? null : Number(n);

// Convert database rows to API records
function goodsRecord(r) {
    const g = {
        id: r.goods_id,
        name: r.name,
        category: r.category,
        qty: Number(r.total_qty),
        unit: r.unit,
        status: r.safety_status,
        lowStockThreshold: num(r.low_stock_threshold),
        lengthCm: num(r.length_cm),
        widthCm: num(r.width_cm),
        heightCm: num(r.height_cm),
        supplierId: r.supplier_id || null,
        image: r.image_data || ''
    };
    g.version = crypto.createHash('sha256').update(JSON.stringify(g)).digest('hex');
    return g;
}

function fail(message, status = 400) {
    const e = new Error(message);
    e.status = status;
    throw e;
}

async function tx(db, fn) {
    const c = await db.getConnection();
    try {
        await c.beginTransaction();
        const result = await fn(c);
        await c.commit();
        return result;
    } catch (e) {
        await c.rollback();
        throw e;
    } finally {
        c.release();
    }
}
const query = async (c, sql, args = []) => (await c.execute(sql, args))[0];

// Read inventory, locations and layout
async function readSnapshot(c, warehouseId) {
    const goods = (await query(c, 'SELECT * FROM goods WHERE is_active=TRUE ORDER BY goods_id')).map(goodsRecord);
    const locations = (await query(c, 'SELECT gl.*,z.warehouse_id,z.name AS zone_name,w.name AS warehouse_name,r.location_type FROM goods_location gl JOIN goods g ON g.goods_id=gl.goods_id JOIN rack r ON r.rack_id=gl.rack_id JOIN zone z ON z.zone_id=r.zone_id JOIN warehouse w ON w.warehouse_id=z.warehouse_id WHERE g.is_active=TRUE')).map(r => ({
        goodsId: r.goods_id,
        rackId: r.rack_id,
        level: Number(r.level_no),
        qty: Number(r.qty),
        warehouseId: Number(r.warehouse_id),
        warehouseName: r.warehouse_name,
        zoneName: r.zone_name,
        locationType: r.location_type
    }));
    const wh = (await query(c, 'SELECT * FROM warehouse ORDER BY warehouse_id')).filter(w => w.status === 'Active');
    const warehouses = wh.map(w => ({
        id: Number(w.warehouse_id),
        name: w.name,
        columns: Number(w.grid_columns),
        rows: Number(w.grid_rows),
        cellMetres: Number(w.cell_metres)
    }));
    const selected = warehouseId == null ? wh[0] : wh.find(w => Number(w.warehouse_id) === warehouseId);
    if (!selected)
        fail('Warehouse not found. Initialize a warehouse first.', 404);
    const zones = (await query(c, 'SELECT * FROM zone WHERE warehouse_id=?', [selected.warehouse_id])).map(r => ({
        id: r.zone_id,
        name: r.name,
        x: r.map_x,
        y: r.map_y,
        w: r.map_width,
        h: r.map_height,
        zoneType: r.zone_type,
        assignedType: r.assigned_type,
        storageType: r.storage_type || 'Rack'
    }));
    const racks = (await query(c, 'SELECT r.*, (SELECT COUNT(*) FROM rack_level l WHERE l.rack_id=r.rack_id) AS levels FROM rack r JOIN zone z ON z.zone_id=r.zone_id WHERE z.warehouse_id=?', [selected.warehouse_id])).map(r => ({
        id: r.rack_id,
        zoneId: r.zone_id,
        x: r.map_x,
        y: r.map_y,
        w: r.map_width,
        h: r.map_height,
        levels: Number(r.levels),
        lengthCm: num(r.length_cm),
        widthCm: num(r.width_cm),
        heightCm: num(r.level_height_cm),
        assignedType: r.assigned_type,
        locationType: r.location_type || 'Rack'
    }));
    const ids = Object.fromEntries((await query(c, 'SELECT * FROM id_sequence')).map(r => [r.entity, Number(r.next_number)]));
    const areas = selected.functional_areas == null ? [] : typeof selected.functional_areas === 'string' ? JSON.parse(selected.functional_areas) : selected.functional_areas;
    const layout = {
        areas,
        warehouseId: Number(selected.warehouse_id),
        zones,
        racks,
        nextZone: ids.zone,
        nextRack: ids.rack,
        mapSettings: {
            columns: Number(selected.grid_columns),
            rows: Number(selected.grid_rows),
            cellMetres: Number(selected.cell_metres)
        }
    };
    layout.version = layoutVersion(layout);
    return {
        goods,
        locations,
        warehouses,
        nextNumber: ids.goods,
        layout
    };
}

function layoutVersion(layout) {
    const ordered = items => items.slice().sort((a, b) => a.id.localeCompare(b.id));
    return crypto.createHash('sha256').update(JSON.stringify({
        warehouseId: layout.warehouseId,
        areas: ordered(layout.areas || []),
        zones: ordered(layout.zones),
        racks: ordered(layout.racks),
        nextZone: layout.nextZone,
        nextRack: layout.nextRack,
        mapSettings: layout.mapSettings
    })).digest('hex');
}

async function snapshot(db, id) {
    return tx(db, c => readSnapshot(c, id));
}

// Validate goods details before writing
function validate(g, create) {
    if (!g || typeof g !== 'object')
        fail('Invalid goods data.');
    for (const [key, max] of [['name', 100], ['category', 100], ['unit', 30]])
        if (typeof g[key] !== 'string' || !g[key].trim() || g[key].trim().length > max)
            fail('Invalid ' + key + '.');
    if (!policy.TYPES.includes(g.status))
        fail('Invalid goods status.');
    if (!Number.isSafeInteger(g.qty) || g.qty < (create ? 1 : 0) || g.qty > 999999999)
        fail('Invalid quantity.');
    if (g.lowStockThreshold !== null && (!Number.isSafeInteger(g.lowStockThreshold) || g.lowStockThreshold < 0 || g.lowStockThreshold > 999999999))
        fail('Invalid low stock threshold.');
    for (const key of ['lengthCm', 'widthCm', 'heightCm'])
        if (typeof g[key] !== 'number' || !Number.isFinite(g[key]) || g[key] < 0.1 || g[key] > 100000)
            fail('Enter valid dimensions.');
    if (typeof g.image !== 'string' || g.image.length > 2800000 || (g.image && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(g.image)))
        fail('Invalid image (max 2 MB).');
    return [g.name.trim(), g.category.trim(), g.qty, g.unit.trim(), g.status, g.lowStockThreshold, g.lengthCm, g.widthCm, g.heightCm, g.image || null];
}

// Create, update and deactivate goods
async function changeGoods(db, action, id, body, actor, recordChange) {
    const values = action === 'delete' ? null : validate(body, action === 'create');
    return tx(db, async c => {
        // Serialize all Goods API mutations. Future location writes must use the same lock protocol.
        const seq = (await query(c, "SELECT next_number FROM id_sequence WHERE entity='goods' FOR UPDATE"))[0];
        if (!seq)
            fail('Missing goods ID sequence.', 409);
        const requestedSupplier = body?.supplierId;
        if (requestedSupplier != null && (typeof requestedSupplier !== 'string' || !/^S\d{3}$/.test(requestedSupplier))) fail('Invalid supplier.');
        if (requestedSupplier && !(await query(c, "SELECT SupplierID FROM Suppliers WHERE SupplierID=? AND Status='Active' FOR UPDATE", [requestedSupplier])).length) fail('Choose an active supplier.', 409);
        if (action === 'create') {
            let n = Number(seq.next_number);
            if (!Number.isSafeInteger(n) || n < 1)
                fail('Invalid ID sequence.', 409);
            do {
                id = 'G' + String(n++).padStart(3, '0');
            } while ((await query(c, 'SELECT goods_id FROM goods WHERE goods_id=?', [id])).length);
            await query(c, 'INSERT INTO goods (goods_id,name,category,total_qty,unit,safety_status,low_stock_threshold,length_cm,width_cm,height_cm,image_data,supplier_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', [id, ...values, requestedSupplier || null]);
            await query(c, "UPDATE id_sequence SET next_number=? WHERE entity='goods'", [n]);
            if (recordChange) await recordChange(c, actor, id, 0, body.qty);
            return { id };
        }
        const old = (await query(c, 'SELECT * FROM goods WHERE goods_id=? AND is_active=TRUE FOR UPDATE', [id]))[0];
        if (!old)
            fail('Goods not found. Refresh inventory.', 404);
        if (body?.version !== goodsRecord(old).version)
            fail('Goods changed since you opened it. Refresh before editing.', 409);
        const allocations = await query(c, 'SELECT * FROM goods_location WHERE goods_id=?', [id]);
        const allocated = allocations.reduce((s, a) => s + Number(a.qty), 0);
        if (action === 'delete') {
            if (allocated)
                fail('Cannot delete allocated goods. Retrieve/unassign them first.', 409);
            await query(c, 'UPDATE goods SET is_active=FALSE WHERE goods_id=?', [id]);
            return { id };
        }
        if (body.qty < allocated)
            fail('Quantity cannot be lower than allocated stock (' + allocated + ').', 409);
        if (allocated && body.unit !== old.unit)
            fail('Unassign all goods before changing storage unit.', 409);
        // Existing stored goods cannot be reclassified to a type prohibited
        // by their assigned rack or designated zone.
        if (body.status !== old.safety_status) {
            for (const a of allocations) {
                const assigned = (await query(c, 'SELECT r.assigned_type AS rack_type,z.zone_type,z.assigned_type AS zone_type_allowed,z.name FROM rack r JOIN zone z ON r.zone_id=z.zone_id WHERE r.rack_id=?', [a.rack_id]))[0];
                if (!assigned)
                    fail('Rack ' + a.rack_id + ' no longer exists.', 409);
                const reason = policy.restriction(body.status, {
                    zoneType: assigned.zone_type,
                    assignedType: assigned.zone_type_allowed,
                    name: assigned.name
                }, { id: a.rack_id, assignedType: assigned.rack_type });
                if (reason)
                    fail(reason + ' Retrieve incompatible goods before changing handling type.', 409);
            }
        }
        for (const a of allocations) {
            const rack = (await query(c, 'SELECT length_cm,width_cm,level_height_cm FROM rack WHERE rack_id=?', [a.rack_id]))[0];
            if (!rack || rack.length_cm === null)
                continue; // legacy unknown capacity, do not invent dimensions
            const rd = [rack.length_cm, rack.width_cm, rack.level_height_cm].map(Number).sort((a, b) => a - b);
            const gd = [body.lengthCm, body.widthCm, body.heightCm].sort((a, b) => a - b);
            if (gd.some((v, i) => v > rd[i]))
                fail('Goods dimensions exceed ' + a.rack_id + ' level dimensions.', 409);
            const other = (await query(c, 'SELECT COALESCE(SUM(gl.qty*g.length_cm*g.width_cm*g.height_cm),0) AS used FROM goods_location gl JOIN goods g ON g.goods_id=gl.goods_id WHERE gl.rack_id=? AND gl.level_no=? AND gl.goods_id<>?', [a.rack_id, a.level_no, id]))[0];
            if (Number(other.used) + Number(a.qty) * gd.reduce((x, y) => x * y, 1) > rd.reduce((x, y) => x * y, 1) + 1e-6)
                fail('Insufficient known volume on ' + a.rack_id + ' level ' + a.level_no + '.', 409);
        }
        await query(c, 'UPDATE goods SET name=?,category=?,total_qty=?,unit=?,safety_status=?,low_stock_threshold=?,length_cm=?,width_cm=?,height_cm=?,image_data=?,supplier_id=? WHERE goods_id=?', [...values, requestedSupplier === undefined ? old.supplier_id || null : requestedSupplier, id]);
        if (recordChange) await recordChange(c, actor, id, Number(old.total_qty), body.qty);
        return { id };
    });
}
module.exports = {
    snapshot,
    changeGoods,
    goodsRecord,
    validate,
    readSnapshot,
    tx,
    query,
    fail
};
