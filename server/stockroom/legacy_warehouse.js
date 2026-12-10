// All mutations share the goods sequence lock with Goods Management.
const { readSnapshot, tx, query, fail } = require('./legacy_goods');
const CELL = 20;
const planner = require('../../public/stockroom/shared/planner-rules');
const int = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
const dimKeys = ['lengthCm', 'widthCm', 'heightCm'];
const measured = o => dimKeys.every(k => typeof o[k] === 'number' && Number.isFinite(o[k]) && o[k] >= 0.1 && o[k] <= 100000);
const volume = o => o.lengthCm * o.widthCm * o.heightCm;
const fits = (g, r) => {
    const a = dimKeys.map(k => g[k]).sort((a, b) => a - b), b = dimKeys.map(k => r[k]).sort((a, b) => a - b);
    return a.every((v, i) => v <= b[i]);
};
const inside = (a, b, margin = 0) => a.x >= b.x && a.y >= b.y + margin && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const same = (a, b) => a && b && a.rackId === b.rackId && a.level === b.level;
const policy = require('../../public/stockroom/shared/classification');
const HANDLING_TYPES = policy.TYPES;

function restriction(goods, rack, layout) {
    return policy.restriction(goods.status, layout.zones.find(z => z.id === rack.zoneId), rack);
}

async function lock(c) {
    if (!(await query(c, "SELECT next_number FROM id_sequence WHERE entity='goods' FOR UPDATE")).length)
        fail('Missing goods sequence.', 409);
}

// Validate map geometry and location configuration
function validateLayout(input, old) {
    if (!input || !Array.isArray(input.zones) || !Array.isArray(input.racks) || input.zones.length > 1200 || input.racks.length > 3600)
        fail('Invalid layout.');
    const m = input.mapSettings;
    if (!m || !int(m.columns, 4, 120) || !int(m.rows, 3, 120) || typeof m.cellMetres !== 'number' || m.cellMetres < 0.1 || m.cellMetres > 5 || Math.abs(m.cellMetres * 100 - Math.round(m.cellMetres * 100)) > 1e-7 || !Number.isFinite(m.cellMetres))
        fail('Invalid warehouse size.');
    if (m.cellMetres !== old.mapSettings.cellMetres && (old.zones.length || old.racks.length || (old.areas || []).length))
        fail('Grid scale is fixed while the warehouse contains layout objects.');
    const bounds = { x: 0, y: 0, w: m.columns * CELL, h: m.rows * CELL };
    const ids = new Set(), names = new Set();
    function geometry(o, kind, minW, minH) {
        if (!o || typeof o.id !== 'string' || !(kind === 'Z' ? /^Z[1-9]\d{0,8}$/ : /^R\d{2,9}$/).test(o.id) || Number(o.id.slice(1)) < 1 || ids.has(o.id) || !int(o.x, 0, 2400) || !int(o.y, 0, 2400) || !int(o.w, minW, 2400) || !int(o.h, minH, 2400) || !inside(o, bounds))
            fail('Invalid ' + kind + ' geometry or ID.');
        ids.add(o.id);
        return {
            id: o.id,
            x: o.x,
            y: o.y,
            w: o.w,
            h: o.h
        };
    }
    const zones = input.zones.map(o => {
        const z = geometry(o, 'Z', 80, 60);
        if (typeof o.name !== 'string' || !o.name.trim() || o.name.trim().length > 100 || names.has(o.name.trim().toLowerCase()))
            fail('Invalid or duplicate zone name.');
        names.add(o.name.trim().toLowerCase());
        const zoneType = o.zoneType || 'General';
        if (!policy.ZONE_TYPES.includes(zoneType))
            fail('Invalid zone type.');
        const assignedType = zoneType === 'Designated' ? o.assignedType : null;
        if (zoneType === 'Designated' && !HANDLING_TYPES.includes(assignedType))
            fail('Select a valid designated type for ' + o.name + '.');
        const storageType = o.storageType || 'Rack';
        if (!policy.STORAGE_TYPES.includes(storageType))
            fail('Invalid storage type.');
        return {
            ...z,
            name: o.name.trim(),
            zoneType,
            assignedType,
            storageType
        };
    });
    const racks = input.racks.map(o => {
        const r = geometry(o, 'R', 1, 1), z = zones.find(z => z.id === o.zoneId);
        if (!z || !inside(r, z, CELL) || !int(o.levels, 1, 20))
            fail('Rack must fit its zone and have 1–20 levels.');
        const prior = old.racks.find(r => r.id === o.id);
        const oldZone = prior && old.zones.find(zone => zone.id === prior.zoneId);
        const locationType = o.locationType || (z.storageType === 'Floor' ? 'Floor' : 'Rack');
        if (!['Rack', 'Floor'].includes(locationType))
            fail('Invalid location type.');
        const priorType = prior && (prior.locationType || (oldZone?.storageType === 'Floor' ? 'Floor' : 'Rack'));
        if (priorType && priorType !== locationType)
            fail('Cannot convert an existing storage position between Rack and Floor. Remove empty positions first.');
        if (z.storageType !== 'Flexible' && z.storageType !== locationType)
            fail('Storage position does not match its zone type.');
        if (locationType === 'Floor' && o.levels !== 1)
            fail('Floor storage must have exactly one level.');
        if (!dimKeys.every(k => o[k] == null) && !measured(o))
            fail('Invalid physical rack dimensions.');
        const dims = dimKeys.map(k => o[k] == null ? null : Number(o[k].toFixed(8)));
        if (!planner.footprintAllowed(o, prior, m.cellMetres))
            fail('Storage footprint must match physical length and width. Correct dimensions in Properties.');
        const assignedType = o.assignedType || null;
        if (assignedType && !HANDLING_TYPES.includes(assignedType))
            fail('Invalid rack type.');
        const rule = policy.rackRule(z, { ...r, assignedType });
        if (rule)
            fail(rule);
        return {
            ...r,
            zoneId: o.zoneId,
            levels: o.levels,
            lengthCm: dims[0],
            widthCm: dims[1],
            heightCm: dims[2],
            assignedType,
            locationType
        };
    });
    for (const items of [zones, racks])
        for (let i = 0; i < items.length; i++)
            for (let j = i + 1; j < items.length; j++)
                if (overlap(items[i], items[j]))
                    fail('Objects cannot overlap.');
    function nextId(key, items) {
        const n = input[key];
        if (!int(n, old[key], 1000000000) || items.some(o => Number(o.id.slice(1)) >= n))
            fail('Invalid ID sequence.');
        return n;
    }
    let areas;
    try {
        areas = planner.validateAreas(input.areas === undefined && !(old.areas || []).length ? [] : input.areas, racks, bounds, old.areas || [], { w: old.mapSettings.columns * CELL, h: old.mapSettings.rows * CELL });
    } catch (e) {
        fail(e.message);
    }
    return {
        areas,
        zones,
        racks,
        nextZone: nextId('nextZone', zones),
        nextRack: nextId('nextRack', racks),
        mapSettings: { columns: m.columns, rows: m.rows, cellMetres: m.cellMetres }
    };
}

// Protect existing goods allocations during layout changes
function validateOccupancy(next, data) {
    for (const a of data.locations.filter(a => data.layout.racks.some(r => r.id === a.rackId))) {
        const rack = next.racks.find(r => r.id === a.rackId);
        if (!rack || a.level > rack.levels)
            fail('Cannot remove an occupied rack or level.', 409);
        const previous = data.layout.racks.find(r => r.id === rack.id);
        // Existing unknown dimensions are allowed, but measured racks with goods cannot become unknown.
        if (!measured(rack) && previous && measured(previous))
            fail('Cannot clear dimensions of an occupied rack.', 409);
        const g = data.goods.find(g => g.id === a.goodsId);
        if (g) {
            const error = restriction(g, rack, next);
            if (error)
                fail('Cannot save classification: ' + error + ' Move incompatible goods first.', 409);
        }
        if (previous && measured(previous) && measured(rack) && (!g || !measured(g)) && [rack.lengthCm, rack.widthCm, rack.heightCm].sort((a, b) => a - b).some((v, i) => v < [previous.lengthCm, previous.widthCm, previous.heightCm].sort((a, b) => a - b)[i]))
            fail('Cannot shrink storage with unknown goods dimensions.', 409);
        if (measured(rack) && g && measured(g) && !fits(g, rack))
            fail('Goods do not fit ' + rack.id + ' level ' + a.level + '.', 409);
    }
    const totals = new Map();
    for (const a of data.locations) {
        const g = data.goods.find(g => g.id === a.goodsId);
        if (g && measured(g)) {
            const k = a.rackId + ':' + a.level;
            totals.set(k, (totals.get(k) || 0) + volume(g) * a.qty);
        }
    }
    for (const r of next.racks)
        if (measured(r))
            for (let l = 1; l <= r.levels; l++)
                if ((totals.get(r.id + ':' + l) || 0) > volume(r) + 1e-6)
                    fail('Insufficient known volume in ' + r.id + ' level ' + l + '.', 409);
}

function isResize(old, next) {
    return ['columns', 'rows', 'cellMetres'].some(k => old.mapSettings[k] !== next.mapSettings[k]);
}

function enforceSizeRole(old, next, actor) {
    if (isResize(old, next) && actor?.Role !== 'Admin')
        fail('Only Admin can resize a warehouse.', 403);
}

// Record warehouse operations and save layout changes
async function audit(c, actor, wh, action, details = {}) {
    if (!actor)
        return; // direct legacy unit tests; HTTP always supplies authenticated actor
    await query(c, 'INSERT INTO warehouse_audit (warehouse_id,warehouse_name,actor_id,actor_name,action,details) VALUES (?,?,?,?,?,?)', [wh.id, wh.name, actor.UserID, actor.Username, action, JSON.stringify(details)]);
}

async function changeLayout(db, body, warehouseId, actor) {
    return tx(db, async c => {
        await lock(c);
        const data = await readSnapshot(c, warehouseId), old = data.layout;
        if (body?.version !== old.version)
            fail('Layout changed. Finish editing, refresh, and try again.', 409);
        const next = validateLayout(body.layout, old);
        enforceSizeRole(old, next, actor);
        validateOccupancy(next, data);
        const wh = old.warehouseId;
        if (body.layout.warehouseId !== wh)
            fail('Wrong warehouse layout.', 409);
        const m = next.mapSettings;
        await query(c, 'UPDATE warehouse SET grid_columns=?,grid_rows=?,cell_metres=?,functional_areas=? WHERE warehouse_id=?', [m.columns, m.rows, m.cellMetres, JSON.stringify(next.areas), wh]);
        for (const z of next.zones) {
            if (old.zones.some(o => o.id === z.id))
                await query(c, 'UPDATE zone SET name=?,map_x=?,map_y=?,map_width=?,map_height=?,zone_type=?,assigned_type=?,storage_type=? WHERE zone_id=?', [z.name, z.x, z.y, z.w, z.h, z.zoneType, z.assignedType, z.storageType, z.id]);
            else
                await query(c, 'INSERT INTO zone (zone_id,warehouse_id,name,map_x,map_y,map_width,map_height,zone_type,assigned_type,storage_type) VALUES (?,?,?,?,?,?,?,?,?,?)', [z.id, wh, z.name, z.x, z.y, z.w, z.h, z.zoneType, z.assignedType, z.storageType]);
        }
        for (const r of next.racks) {
            const prior = old.racks.find(o => o.id === r.id), values = [r.zoneId, r.x, r.y, r.w, r.h, r.lengthCm, r.widthCm, r.heightCm, r.assignedType, r.locationType];
            if (prior)
                await query(c, 'UPDATE rack SET zone_id=?,map_x=?,map_y=?,map_width=?,map_height=?,length_cm=?,width_cm=?,level_height_cm=?,assigned_type=?,location_type=? WHERE rack_id=?', [...values, r.id]);
            else
                await query(c, 'INSERT INTO rack (zone_id,map_x,map_y,map_width,map_height,length_cm,width_cm,level_height_cm,assigned_type,location_type,rack_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [...values, r.id]);
            for (let l = (prior?.levels || 0) + 1; l <= r.levels; l++)
                await query(c, 'INSERT INTO rack_level (rack_id,level_no) VALUES (?,?)', [r.id, l]);
            if (prior && r.levels < prior.levels)
                await query(c, 'DELETE FROM rack_level WHERE rack_id=? AND level_no>?', [r.id, r.levels]);
        }
        for (const r of old.racks.filter(o => !next.racks.some(n => n.id === o.id))) {
            await query(c, 'DELETE FROM rack_level WHERE rack_id=?', [r.id]);
            await query(c, 'DELETE FROM rack WHERE rack_id=?', [r.id]);
        }
        for (const z of old.zones.filter(o => !next.zones.some(n => n.id === o.id)))
            await query(c, 'DELETE FROM zone WHERE zone_id=?', [z.id]);
        await query(c, "UPDATE id_sequence SET next_number=? WHERE entity='zone'", [next.nextZone]);
        await query(c, "UPDATE id_sequence SET next_number=? WHERE entity='rack'", [next.nextRack]);
        await audit(c, actor, data.warehouses.find(w => w.id === wh), isResize(old, next) ? 'Resize' : 'Edit layout', {
            before: old.mapSettings,
            after: next.mapSettings,
            zones: next.zones.length,
            positions: next.racks.length,
            areas: next.areas.length
        });
        return readSnapshot(c, warehouseId);
    });
}

// Validate and execute goods allocation changes
function planMove(data, body, sourceLayout = data.layout) {
    if (!body || !int(body.qty, 1, 999999999))
        fail('Enter a positive whole-number quantity.');
    const g = data.goods.find(g => g.id === body.goodsId);
    if (!g || g.version !== body.goodsVersion || data.layout.version !== body.layoutVersion)
        fail('Goods or layout changed. Close the form, refresh and try again.', 409);
    const { source, destination, qty } = body;
    function check(p, layout) {
        if (p === null)
            return;
        const r = p && layout.racks.find(r => r.id === p.rackId);
        if (!r || !int(p.level, 1, r.levels))
            fail('Invalid storage location.', 409);
    }
    if (sourceLayout.warehouseId !== data.layout.warehouseId && (!source || !destination || body.sourceWarehouseId !== sourceLayout.warehouseId || !data.warehouses.some(w => w.id === sourceLayout.warehouseId)))
        fail('Invalid transfer source.', 409);
    check(source, sourceLayout);
    check(destination, data.layout);
    if ((!source && !destination) || same(source, destination))
        fail('Choose a different storage location.');
    const locations = data.locations.filter(a => a.goodsId === g.id), at = p => locations.find(a => same(a, p))?.qty || 0;
    if (source && sourceLayout.warehouseId !== data.layout.warehouseId && !locations.some(a => same(a, source) && a.warehouseId === sourceLayout.warehouseId))
        fail('Invalid transfer source.', 409);
    const available = source ? at(source) : g.qty - locations.reduce((s, a) => s + a.qty, 0), destQty = destination ? at(destination) : 0;
    if (available !== body.sourceAvailable || destQty !== body.destinationQty)
        fail('Storage quantities changed. Close the form and refresh.', 409);
    if (qty > available)
        fail('Insufficient source quantity.', 409);
    if (destination) {
        const r = data.layout.racks.find(r => r.id === destination.rackId);
        const restrict = restriction(g, r, data.layout);
        if (restrict)
            fail(restrict, 409);
        if (!measured(g) || !measured(r) || !fits(g, r))
            fail('Set valid goods and rack dimensions; goods must fit.', 409);
        let used = 0;
        for (const a of data.locations.filter(a => same(a, destination))) {
            const stored = data.goods.find(g => g.id === a.goodsId);
            if (!stored || !measured(stored))
                fail('Some stored goods have unknown dimensions.', 409);
            used += volume(stored) * a.qty;
        }
        if (used + volume(g) * qty > volume(r) + 1e-6)
            fail('Insufficient remaining rack capacity.', 409);
    }
    return { sourceQty: available - qty, destQty: destQty + qty };
}

async function moveGoods(db, body, warehouseId, actor, recordMove) {
    return tx(db, async c => {
        await lock(c);
        const data = await readSnapshot(c, warehouseId);
        let sourceLayout = data.layout;
        const from = body?.sourceWarehouseId;
        if (from != null && from !== data.layout.warehouseId) {
            if (!int(from, 1, 4294967295) || !body.source || !body.destination || !data.warehouses.some(w => w.id === from))
                fail('Invalid transfer source warehouse.', 409);
            sourceLayout = (await readSnapshot(c, from)).layout;
        }
        const plan = planMove(data, body, sourceLayout);
        const { goodsId, source, destination } = body;
        if (source) {
            if (plan.sourceQty === 0)
                await query(c, 'DELETE FROM goods_location WHERE goods_id=? AND rack_id=? AND level_no=?', [goodsId, source.rackId, source.level]);
            else
                await query(c, 'UPDATE goods_location SET qty=? WHERE goods_id=? AND rack_id=? AND level_no=?', [plan.sourceQty, goodsId, source.rackId, source.level]);
        }
        if (destination)
            await query(c, 'INSERT INTO goods_location (goods_id,rack_id,level_no,qty) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE qty=?', [goodsId, destination.rackId, destination.level, plan.destQty, plan.destQty]);
        const details = {
            goodsId,
            source,
            destination,
            qty: body.qty,
            sourceWarehouseId: source ? sourceLayout.warehouseId : null,
            destinationWarehouseId: destination ? data.layout.warehouseId : null
        };
        await audit(c, actor, data.warehouses.find(w => w.id === data.layout.warehouseId), 'Stock movement', details);
        if (sourceLayout.warehouseId !== data.layout.warehouseId)
            await audit(c, actor, data.warehouses.find(w => w.id === sourceLayout.warehouseId), 'Stock movement', details);
        if (recordMove) await recordMove(c, actor, details);
        return readSnapshot(c, warehouseId);
    });
}

// Warehouse creation and management
async function createWarehouse(db, body, actor) {
    if (actor && actor.Role !== 'Admin')
        fail('Only Admin can create warehouses.', 403);
    const { name, columns, rows, cellMetres, initialLayout } = body || {};
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 100 || !int(columns, 4, 120) || !int(rows, 3, 120) || typeof cellMetres !== 'number' || !Number.isFinite(cellMetres) || cellMetres < .1 || cellMetres > 5 || Math.abs(cellMetres * 100 - Math.round(cellMetres * 100)) > 1e-7 || !['simple', 'custom'].includes(initialLayout))
        fail('Invalid warehouse details.');
    return tx(db, async c => {
        await lock(c);
        if ((await query(c, 'SELECT warehouse_id FROM warehouse WHERE name=?', [name.trim()])).length)
            fail('Warehouse name already exists.', 409);
        const result = await query(c, 'INSERT INTO warehouse (name,grid_columns,grid_rows,cell_metres) VALUES (?,?,?,?)', [name.trim(), columns, rows, cellMetres]);
        const id = Number(result.insertId);
        if (initialLayout === 'simple') {
            const row = (await query(c, "SELECT next_number FROM id_sequence WHERE entity='zone' FOR UPDATE"))[0];
            if (!row)
                fail('Missing zone sequence.', 409);
            let n = Number(row.next_number);
            while ((await query(c, 'SELECT zone_id FROM zone WHERE zone_id=?', ['Z' + n])).length)
                n++;
            await query(c, "INSERT INTO zone (zone_id,warehouse_id,name,map_x,map_y,map_width,map_height,zone_type,assigned_type,storage_type) VALUES (?,?,?,0,0,?,?,'Mixed',NULL,'Flexible')", ['Z' + n, id, 'Main storage', columns * CELL, rows * CELL]);
            await query(c, "UPDATE id_sequence SET next_number=? WHERE entity='zone'", [n + 1]);
        }
        await audit(c, actor, { id, name: name.trim() }, 'Create', { columns, rows, cellMetres, initialLayout });
        return readSnapshot(c, id);
    });
}
// Old Trash rows are treated as Archived without rewriting or losing their layout.
function hasFunctionalAreas(w) {
    if (w.functional_areas == null)
        return false;
    try {
        const areas = typeof w.functional_areas === 'string' ? JSON.parse(w.functional_areas) : w.functional_areas;
        return !Array.isArray(areas) || areas.length > 0;
    } catch {
        return true;
    }
}
// Admin asset management. Mutations use the same lock and transaction as stock moves.
async function managementList(db) {
    return tx(db, async c => {
        const rows = await query(c, `SELECT w.*,
        (SELECT COUNT(*) FROM zone z WHERE z.warehouse_id=w.warehouse_id) AS zone_count,
        (SELECT COUNT(*) FROM rack r JOIN zone z ON z.zone_id=r.zone_id WHERE z.warehouse_id=w.warehouse_id) AS position_count,
        (SELECT COUNT(*) FROM goods_location gl JOIN rack r ON r.rack_id=gl.rack_id JOIN zone z ON z.zone_id=r.zone_id WHERE z.warehouse_id=w.warehouse_id) AS allocations,
        (SELECT COUNT(*) FROM warehouse_audit a WHERE a.warehouse_id=w.warehouse_id AND a.action='Create') AS created_here,
        (SELECT COUNT(*) FROM warehouse_audit a WHERE a.warehouse_id=w.warehouse_id AND a.action='Stock movement') AS movements
        FROM warehouse w ORDER BY w.warehouse_id`);
        const entries = await query(c, 'SELECT audit_id,warehouse_name,actor_name,actor_id,action,created_at,details FROM warehouse_audit ORDER BY audit_id DESC LIMIT 50');
        return {            
warehouses: rows.map(w => ({
                id: Number(w.warehouse_id),
                name: w.name,
                status: w.status === 'Trash' ? 'Archived' : w.status,
                columns: Number(w.grid_columns),
                rows: Number(w.grid_rows),
                cellMetres: Number(w.cell_metres),
                zoneCount: Number(w.zone_count),
                positionCount: Number(w.position_count),
                hasLayout: Number(w.zone_count) > 0 || Number(w.position_count) > 0 || hasFunctionalAreas(w),
                occupied: Number(w.allocations) > 0,
                canDelete: Number(w.allocations) === 0 && Number(w.movements) === 0 && Number(w.zone_count) === 0 && Number(w.position_count) === 0 && !hasFunctionalAreas(w),
                historyUnknown: Number(w.created_here) === 0,
                hasStockHistory: Number(w.movements) > 0
            })), audit: entries        
};
    });
}

async function manageWarehouse(db, id, body, actor, verifyPassword) {
    if (actor?.Role !== 'Admin')
        fail('Only Admin can manage warehouses.', 403);
    if (!int(id, 1, 4294967295))
        fail('Invalid warehouse ID.');
    const action = body?.action;
    if (!['rename', 'archive', 'restore', 'delete'].includes(action))
        fail('Invalid management action.');
    // Reauthenticate before reserving a connection or taking inventory locks.
    if (action === 'delete') {
        if (typeof verifyPassword !== 'function')
            fail('Admin password verification is required.', 403);
        await verifyPassword(body.password, actor);
    }
    return tx(db, async c => {
        await lock(c);
        const w = (await query(c, 'SELECT * FROM warehouse WHERE warehouse_id=? FOR UPDATE', [id]))[0];
        if (!w)
            fail('Warehouse not found.', 404);
        const wh = { id, name: w.name };
        if (action === 'rename') {
            const name = body.name;
            if (typeof name !== 'string' || !name.trim() || name.trim().length > 100)
                fail('Invalid warehouse name.');
            if ((await query(c, 'SELECT warehouse_id FROM warehouse WHERE name=? AND warehouse_id<>?', [name.trim(), id])).length)
                fail('Warehouse name already exists.', 409);
            await query(c, 'UPDATE warehouse SET name=? WHERE warehouse_id=?', [name.trim(), id]);
            await audit(c, actor, wh, 'Rename', { newName: name.trim() });
        } else if (action === 'restore') {
            if (!['Archived', 'Trash'].includes(w.status))
                fail('Warehouse is already active.', 409);
            if (body.confirmName !== w.name)
                fail('Enter the exact warehouse name to confirm.', 400);
            await query(c, "UPDATE warehouse SET status='Active' WHERE warehouse_id=?", [id]);
            await audit(c, actor, wh, 'Restore', { previousStatus: w.status });
        } else {
            if (body.confirmName !== w.name)
                fail('Enter the exact warehouse name to confirm.', 400);
            const occupied = await query(c, 'SELECT gl.goods_id FROM goods_location gl JOIN rack r ON r.rack_id=gl.rack_id JOIN zone z ON z.zone_id=r.zone_id WHERE z.warehouse_id=? LIMIT 1', [id]);
            if (occupied.length)
                fail('Warehouse contains goods. Retrieve or transfer them first.', 409);
            if (w.status === 'Active') {
                const active = await query(c, "SELECT warehouse_id FROM warehouse WHERE status='Active'");
                if (active.length <= 1)
                    fail('Keep at least one active warehouse.', 409);
            }
            if (action === 'archive') {
                if (w.status !== 'Active')
                    fail('Only an active warehouse can be archived.', 409);
                await query(c, "UPDATE warehouse SET status='Archived' WHERE warehouse_id=?", [id]);
                await audit(c, actor, wh, 'Archive');
            } else {
                const history = await query(c, "SELECT action FROM warehouse_audit WHERE warehouse_id=? AND action IN ('Create','Stock movement')", [id]);
                if (history.some(a => a.action === 'Stock movement'))
                    fail('Recorded stock history exists. Archive this warehouse instead.', 409);
                const historyUnknown = !history.some(a => a.action === 'Create');
                if (hasFunctionalAreas(w) || (await query(c, 'SELECT zone_id FROM zone WHERE warehouse_id=? LIMIT 1', [id])).length)
                    fail('Clear all zones, storage positions and functional areas before deleting. Restore archived warehouses to edit their layout.', 409);
                if (historyUnknown && body.acknowledgeUnknownHistory !== true)
                    fail('Earlier stock history is unavailable. Confirm that no linked business records exist or archive instead.', 409);
                try {
                    await query(c, 'DELETE FROM warehouse WHERE warehouse_id=?', [id]);
                } catch (e) {
                    if (e.code === 'ER_ROW_IS_REFERENCED_2' || e.code === 'ER_ROW_IS_REFERENCED')
                        fail('Linked database records prevent deletion. Archive this warehouse instead.', 409);
                    throw e;
                }

                await audit(c, actor, wh, 'Permanent delete', { historyUnknown, acknowledgedUnknownHistory: historyUnknown && body.acknowledgeUnknownHistory === true });
            }
        }
        return { ok: true };
    });
}
module.exports = {
    changeLayout,
    moveGoods,
    validateLayout,
    validateOccupancy,
    planMove,
    createWarehouse,
    manageWarehouse,
    managementList,
    enforceSizeRole
};
