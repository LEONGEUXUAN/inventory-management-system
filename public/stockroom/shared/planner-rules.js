// Shared geometry and volume rules; used by both browser and server.
(function(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports)
        module.exports = api;
    else
        root.StockroomPlanner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    const TYPES = Object.freeze(['Walkway', 'Vehicle Lane', 'Entrance', 'Emergency Exit', 'Obstacle', 'Loading Area', 'Emergency Route']);
    const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    const isDoor = a => ['Entrance', 'Emergency Exit'].includes(a.type);
    function boundaryEdge(a, b) {
        if (a.x === 0)
            return 'left';
        if (a.x + a.w === b.w)
            return 'right';
        if (a.y === 0)
            return 'top';
        if (a.y + a.h === b.h)
            return 'bottom';
        return '';
    }
    function snapDoor(a, b) {
        if (!isDoor(a) || a.w > b.w || a.h > b.h)
            return a;
        a.x = Math.max(0, Math.min(b.w - a.w, a.x));
        a.y = Math.max(0, Math.min(b.h - a.h, a.y));
        if (boundaryEdge(a, b))
            return a;
        const edges = [['x', 0, a.x], ['x', b.w - a.w, b.w - a.w - a.x], ['y', 0, a.y], ['y', b.h - a.h, b.h - a.h - a.y]];
        edges.sort((a, b) => a[2] - b[2]);
        a[edges[0][0]] = edges[0][1];
        return a;
    }
    function areasCompatible(a, b) {
        const pedestrian = t => ['Walkway', 'Emergency Route'].includes(t);
        if (isDoor(a) || isDoor(b)) {
            const other = isDoor(a) ? b : a;
            return pedestrian(other.type) || other.type === 'Vehicle Lane' && (isDoor(a) ? a : b).type === 'Entrance';
        }
        return pedestrian(a.type) && pedestrian(b.type) || a.type === 'Vehicle Lane' && b.type === 'Vehicle Lane';
    }
    function validateAreas(areas, racks, bounds, previous = [], previousBounds = bounds) {
        if (!Array.isArray(areas) || areas.length > 500)
            throw new Error('Invalid functional areas (maximum 500).');
        const ids = new Set();
        const result = areas.map(a => {
            if (!a || typeof a.id !== 'string' || !/^A[1-9]\d{0,8}$/.test(a.id) || ids.has(a.id) || !TYPES.includes(a.type) || typeof a.name !== 'string' || !a.name.trim() || a.name.trim().length > 100)
                throw new Error('Invalid functional area ID, name or type.');
            if (!['x', 'y', 'w', 'h'].every(k => Number.isSafeInteger(a[k])) || a.x < 0 || a.y < 0 || a.w < 20 || a.h < 20 || a.x + a.w > bounds.w || a.y + a.h > bounds.h)
                throw new Error('Functional area must fit inside the warehouse (minimum 1 × 1 cell).');
            if (isDoor(a) && !boundaryEdge(a, bounds)) {
                const old = previous.find(o => o.id === a.id);
                if (!old || boundaryEdge(old, previousBounds) || !['type', 'x', 'y', 'w', 'h'].every(k => old[k] === a[k]))
                    throw new Error('Entrances and emergency exits must touch the warehouse boundary.');
            }
            ids.add(a.id);
            return {
                id: a.id,
                type: a.type,
                name: a.name.trim(),
                x: a.x,
                y: a.y,
                w: a.w,
                h: a.h
            };
        });
        for (let i = 0; i < result.length; i++) {
            if (racks.some(r => overlap(r, result[i])))
                throw new Error('Functional areas cannot overlap storage positions.');
            if (result.slice(0, i).some(a => overlap(a, result[i]) && !areasCompatible(a, result[i])))
                throw new Error('These functional area types cannot overlap.');
        }
        return result;
    }
    const dimensions = o => !!o && ['lengthCm', 'widthCm', 'heightCm'].every(k => Number.isFinite(o[k]) && o[k] >= 0.1 && o[k] <= 100000);
    // Map units are integers; 20 units represent one warehouse-specific grid cell.
    const cmPerUnit = scale => scale * 100 / 20;
    const unitsFromCm = (cm, scale) => Math.max(1, Math.round(cm / cmPerUnit(scale)));
    const cmFromUnits = (units, scale) => Number((units * cmPerUnit(scale)).toFixed(8));
    function syncFootprint(r, scale) {
        if (dimensions(r)) {
            r.w = unitsFromCm(r.lengthCm, scale);
            r.h = unitsFromCm(r.widthCm, scale);
        }
        return r;
    }
    function syncFloorDimensions(r, scale) {
        if (dimensions(r)) {
            r.lengthCm = cmFromUnits(r.w, scale);
            r.widthCm = cmFromUnits(r.h, scale);
        }
        return r;
    }
    function footprintMatches(r, scale) {
        return !dimensions(r) || (r.w === unitsFromCm(r.lengthCm, scale) && r.h === unitsFromCm(r.widthCm, scale));
    }
    // Keep existing measured legacy footprints until explicitly corrected. Rotation preserves volume.
    function footprintAllowed(r, prior, scale) {
        if (footprintMatches(r, scale))
            return true;
        if (!prior || !dimensions(prior))
            return false;
        return (r.w === prior.w && r.h === prior.h && r.lengthCm === prior.lengthCm && r.widthCm === prior.widthCm) ||
            (r.w === prior.h && r.h === prior.w && r.lengthCm === prior.widthCm && r.widthCm === prior.lengthCm);
    }
    function rotateFootprint(r) {
        [r.w, r.h] = [r.h, r.w];
        if (dimensions(r))
            [r.lengthCm, r.widthCm] = [r.widthCm, r.lengthCm];
        return r;
    }
    const volume = o => o.lengthCm * o.widthCm * o.heightCm;
    function capacity(rack, goods, locations) {
        if (!dimensions(rack) || !Number.isInteger(rack.levels) || rack.levels < 1)
            return { known: false, reason: 'Storage dimensions not set' };
        let used = 0;
        const total = volume(rack) * rack.levels;
        const byId = goods instanceof Map ? goods : new Map(goods.map(g => [g.id, g]));
        for (const a of locations) {
            if (a.rackId !== rack.id)
                continue;
            const g = byId.get(a.goodsId);
            if (!dimensions(g) || !Number.isSafeInteger(a.qty) || a.qty < 0)
                return { known: false, reason: 'Stored goods dimensions unknown' };
            used += volume(g) * a.qty;
        }
        return { known: true, used, total, percent: used / total * 100 };
    }
    // Sum usable remaining volume per level; an overfilled level cannot consume another level's space.
    function freeCapacity(rack, goods, locations) {
        const c = capacity(rack, goods, locations);
        if (!c.known)
            return c;
        const byId = goods instanceof Map ? goods : new Map(goods.map(g => [g.id, g]));
        const limit = volume(rack), used = Array(rack.levels).fill(0);
        for (const a of locations) {
            if (a.rackId !== rack.id)
                continue;
            if (!Number.isInteger(a.level) || a.level < 1 || a.level > rack.levels)
                return { known: false, reason: 'Invalid storage level' };
            used[a.level - 1] += volume(byId.get(a.goodsId)) * a.qty;
        }
        const free = used.map(u => Math.max(0, limit - u));
        const largest = Math.max(...free), remaining = free.reduce((sum, v) => sum + v, 0);
        return {
            ...c,
            remaining,
            freePercent: remaining / c.total * 100,
            largest,
            bestLevel: free.indexOf(largest) + 1,
            overfull: used.some(u => u > limit),
            empty: c.used === 0
        };
    }
    function spaceState(c) {
        return !c.known ? 'unknown' : c.empty ? 'empty' : c.remaining > 0 ? 'available' : 'full';
    }
    function spaceMatches(c, filter) {
        return filter === 'all' || (filter === 'available' ? c.known && c.remaining > 0 : spaceState(c) === filter);
    }
    function spaceStyle(c) {
        const state = spaceState(c);
        if (state === 'unknown')
            return { color: '#64748b', label: 'Unknown' };
        const p = c.freePercent;
        const label = p > 0 && p < .1 ? '<0.1' : p < 100 && p >= 99.95 ? '>99.9' : Number(p.toFixed(1));
        return { color: state === 'full' ? '#dc4848' : state === 'empty' ? '#94a3b8' : p < 20 ? '#d9a021' : '#22a06b', label: label + '% free' };
    }
    function capacityStyle(c) {
        if (!c.known)
            return { color: '#64748b', label: 'Unknown' };
        const p = c.percent;
        return { color: p === 0 ? '#94a3b8' : p >= 80 ? '#dc4848' : p >= 50 ? '#d9a021' : '#22a06b', label: (p > 0 && p < .1 ? '<0.1' : Number(p.toFixed(1))) + '%' };
    }
    return {
        TYPES,
        isDoor,
        boundaryEdge,
        snapDoor,
        areasCompatible,
        validateAreas,
        capacity,
        capacityStyle,
        freeCapacity,
        spaceState,
        spaceMatches,
        spaceStyle,
        unitsFromCm,
        cmFromUnits,
        syncFootprint,
        syncFloorDimensions,
        footprintMatches,
        footprintAllowed,
        rotateFootprint
    };
});
