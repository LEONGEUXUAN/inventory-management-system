// MySQL-backed browser cache. Business writes go through the server API.
const STORAGE_KEY = 'stockroom-simple-v1';
let warehouses = [];
let selectedWarehouseId = Number(new URLSearchParams(location.search).get('warehouseId')) || null;
try {
    if (!selectedWarehouseId)
        selectedWarehouseId = Number(sessionStorage.getItem('stockroom-selected-warehouse')) || null;
} catch (e) { }
let goodsList = [], goodsLocations = [], nextNumber = 1, storageReady = false;

async function apiRequest(url, method = 'GET', body) {
    const headers = {};
    if (body !== undefined)
        headers['Content-Type'] = 'application/json';
    const response = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(30000)
    });
    const data = await response.json().catch(() => {
        throw new Error('Invalid server response. Open the Node.js website, not Go Live.');
    });
    if (response.status === 401)
        window.top.location.replace('/login.html');
    if (!response.ok)
        throw new Error(data.error || 'Request failed.');
    return data;
}
// Keep one snapshot request in flight. Polling never replaces an open editor's data.
let databaseRefreshPending = null;
let warehouseWritePending = false;
let lastDatabaseSync = null;
let snapshotSignature = null;
let databaseSyncTimer = null;

function syncPaused() {
    return warehouseWritePending || document.hidden || !get('overlay').hidden ||
        layoutEditing || Boolean(drag) || !get('rackAssignForm').hidden || !get('warehouseSizeForm').hidden || !get('warehouseManagementPanel').hidden || !get('createWarehouseForm').hidden;
}

function snapshotKey(data) {
    // The server's goods version includes image content. Avoid duplicating image data in the key.
    const sorted = (items, key) => items.slice().sort((a, b) => key(a).localeCompare(key(b)));
    return JSON.stringify({
        goods: sorted(data.goods, g => g.id).map(g => g.version ? [g.id, g.version] : g),
        locations: sorted(data.locations, a => JSON.stringify([a.goodsId, a.rackId, a.level])),
        warehouses: data.warehouses,
        nextNumber: data.nextNumber,
        layout: {
            ...data.layout,
            zones: sorted(data.layout.zones, z => z.id),
            racks: sorted(data.layout.racks, r => r.id)
        }
    });
}

async function readDatabaseSnapshot() {
    let response = await fetch('/api/stockroom/snapshot' + (selectedWarehouseId ? '?warehouseId=' + selectedWarehouseId : ''), { cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (response.status === 404 && selectedWarehouseId) {
        // Selected warehouse was archived or deleted by Admin. Load the first active one.
        response = await fetch('/api/stockroom/snapshot', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
        if (response.ok) {
            const url = new URL(location.href);
            url.searchParams.delete('warehouseId');
            url.searchParams.delete('locate');
            history.replaceState(null, '', url.toString());
        }
    }
    if (!response.ok)
        throw new Error('Database request failed (' + response.status + ').');
    const data = await response.json();
    if (!validAllocations(data.goods, data.locations) || !validMapSettings(mapSettings(data.layout)))
        throw new Error('Invalid database data.');
    return data;
}

function applyDatabaseSnapshot(data) {
    const key = snapshotKey(data);
    const changed = key !== snapshotSignature;
    if (changed) {
        goodsList = data.goods;
        goodsLocations = data.locations;
        nextNumber = data.nextNumber;
        warehouseLayout = data.layout;
        warehouses = data.warehouses;
        selectedWarehouseId = data.layout.warehouseId;
        updateMapBounds(warehouseLayout);
        try {
            if (new URLSearchParams(location.search).get('embed') === 'warehouse')
                sessionStorage.setItem('stockroom-selected-warehouse', String(selectedWarehouseId));
        } catch (e) { }
        updateWarehouseOptions();
        snapshotSignature = key;
    }
    storageReady = true;
    lastDatabaseSync = new Date();
    return changed;
}

async function loadDatabase() {
    applyDatabaseSnapshot(await readDatabaseSnapshot());
}

function updateDatabaseStatus() {
    const status = document.getElementById('databaseStatus');
    if (!status)
        return;
    const paused = syncPaused();
    const label = storageReady ? (paused ? 'Sync paused' : 'Connected') : 'Disconnected';
    const title = (lastDatabaseSync ? 'Last checked: ' + lastDatabaseSync.toLocaleTimeString() : 'No successful connection yet') +
        (paused ? ' · Automatic refresh paused while editing or inactive.' : ' · Automatic check every 5 seconds.');
    document.body.classList.toggle('stockroom-no-data', !snapshotSignature);
    status.textContent = '● ' + label;
    status.style.color = storageReady ? (paused ? 'var(--muted)' : 'var(--green)') : '#c75e50';
    status.title = title;
    const button = get('refreshDatabase');
    button.disabled = paused || Boolean(databaseRefreshPending);
    button.title = paused ? 'Close the editor to refresh data' : 'Refresh database now';
}

async function performDatabaseRefresh(background) {
    try {
        const data = await readDatabaseSnapshot();
        // An editor may have opened while the request was in flight.
        if (background && syncPaused())
            return false;
        const wasReady = storageReady;
        const changed = applyDatabaseSnapshot(data);
        get('storageWarning').hidden = true;
        get('addButton').disabled = false;
        if (changed || !wasReady) {
            displayGoods();
            renderLayout();
        }
        return true;
    } catch (e) {
        if (background && syncPaused())
            return false;
        const wasReady = storageReady;
        storageReady = false;
        get('addButton').disabled = true;
        get('storageWarning').textContent = 'MySQL connection unavailable. Check your .env credentials, confirm the ims_integration database exists, and run /api/stockroom/health. Changes are disabled until connected.';
        get('storageWarning').hidden = false;
        if (wasReady) {
            displayGoods();
            renderLayout();
        }
        console.warn('Database refresh failed:', e.message);
        return false;
    }
}

async function refreshDatabase({ background = false } = {}) {
    if (background && (databaseRefreshPending || syncPaused()))
        return false;
    // Successful CRUD calls use a fresh request even if a poll was already running.
    if (databaseRefreshPending) {
        await databaseRefreshPending;
        return refreshDatabase({ background });
    }
    const task = performDatabaseRefresh(background);
    databaseRefreshPending = task;
    updateDatabaseStatus();
    try {
        return await task;
    }
    finally {
        if (databaseRefreshPending === task)
            databaseRefreshPending = null;
        updateDatabaseStatus();
    }
}

function scheduleDatabaseCheck() {
    updateDatabaseStatus();
    if (!syncPaused())
        void refreshDatabase({ background: true });
}

function initDatabaseSync() {
    // Reuse the existing button and move it into the header. No module HTML rebuild required.
    const button = get('refreshDatabase');
    const oldRow = button.parentElement;
    const status = document.createElement('span');
    status.id = 'databaseStatus';
    status.className = 'muted';
    status.setAttribute('role', 'status');
    status.style.fontSize = '12px';
    status.style.whiteSpace = 'nowrap';
    button.textContent = '↻';
    button.setAttribute('aria-label', 'Refresh database now');
    button.style.padding = '4px 8px';
    button.style.fontSize = '16px';
    const theme = get('topTheme');
    theme.before(status, button);
    oldRow.hidden = true;
    button.onclick = () => {
        if (!syncPaused())
            void refreshDatabase({ background: true });
    };
    updateDatabaseStatus();
    clearInterval(databaseSyncTimer);
    databaseSyncTimer = setInterval(scheduleDatabaseCheck, 5000);
    document.addEventListener('visibilitychange', scheduleDatabaseCheck);
    // Reflect pause/resume immediately without refreshing or touching input values.
    const observer = new MutationObserver(updateDatabaseStatus);
    for (const id of ['overlay', 'rackAssignForm', 'warehouseSizeForm', 'layoutTools', 'warehouseManagementPanel', 'createWarehouseForm']) {
        observer.observe(get(id), { attributes: true, attributeFilter: ['hidden', 'open'] });
    }
}

// GoodsLocation is a separate collection. A single storage write keeps totals consistent.
function legacyLocations(list) {
    return list.filter(g => g.rack && g.qty > 0).map(g => ({ goodsId: g.id, rackId: g.rack, level: Number(g.level), qty: g.qty }));
}

function allocationsFor(id, locations = goodsLocations) {
    return locations.filter(a => a.goodsId === id);
}

function allocatedQuantity(id, locations = goodsLocations) {
    return allocationsFor(id, locations).reduce((sum, a) => sum + a.qty, 0);
}

function unassignedQuantity(goods, locations = goodsLocations) {
    return goods.qty - allocatedQuantity(goods.id, locations);
}

function validAllocations(list, locations) {
    const keys = new Set();
    for (const a of locations) {
        const key = JSON.stringify([a.goodsId, a.rackId, a.level]);
        if (keys.has(key) || !list.some(g => g.id === a.goodsId) || typeof a.rackId !== 'string' || !a.rackId || !Number.isSafeInteger(a.level) || a.level < 1 || !Number.isSafeInteger(a.qty) || a.qty <= 0)
            return false;
        keys.add(key);
    }
    return list.every(g => Number.isSafeInteger(g.qty) && g.qty >= 0 && allocatedQuantity(g.id, locations) <= g.qty);
}
// Legacy localStorage inventory writers remain disabled.
function saveGoods() {
    return false;
}

function persistInventory() {
    return false;
}

function rackGoods(rackId, list = goodsList, locations = goodsLocations) {
    return locations.filter(a => a.rackId === rackId).map(a => {
        const g = list.find(g => g.id === a.goodsId);
        return g ? { ...g, qty: a.qty, rack: a.rackId, level: a.level } : null;
    }).filter(Boolean);
}

function generateID() {
    return 'G' + String(nextNumber).padStart(3, '0');
}

// Layout data has its own key; existing goods IDs and assignments stay unchanged.
const LAYOUT_KEY = 'stockroom-layout-v1';
// One logical cell is always 20 map units. The real-world scale is configurable.
const CELL_SIZE = 20;
const DEFAULT_MAP_SETTINGS = { columns: 40, rows: 24, cellMetres: 0.5 };

function mapSettings(layout) {
    return layout.mapSettings || DEFAULT_MAP_SETTINGS;
}

function validMapSettings(settings) {
    return Number.isInteger(settings.columns) && settings.columns >= 4 && settings.columns <= 120 &&
        Number.isInteger(settings.rows) && settings.rows >= 3 && settings.rows <= 120 &&
        Number.isFinite(settings.cellMetres) && settings.cellMetres >= 0.1 && settings.cellMetres <= 5 &&
        Math.abs(settings.cellMetres * 100 - Math.round(settings.cellMetres * 100)) < 1e-7;
}
let MAP_WIDTH = 800, MAP_HEIGHT = 480;

function updateMapBounds(layout) {
    const settings = mapSettings(layout);
    MAP_WIDTH = settings.columns * CELL_SIZE;
    MAP_HEIGHT = settings.rows * CELL_SIZE;
}
const layoutReady = true; // V4.2.2 server-backed layout and allocation writes
let warehouseLayout = {
    areas: [],
    zones: [],
    racks: [],
    nextZone: 1,
    nextRack: 1,
    mapSettings: DEFAULT_MAP_SETTINGS
};
// Prevent overlapping writes or navigation during a warehouse mutation.
async function warehouseWrite(url, method, body) {
    if (warehouseWritePending || !storageReady)
        throw new Error('Database unavailable or another save is in progress.');
    warehouseWritePending = true;
    get('workspace').inert = true;
    updateDatabaseStatus();
    try {
        if (databaseRefreshPending)
            await databaseRefreshPending;
        const data = await apiRequest(url + '?warehouseId=' + selectedWarehouseId, method, body);
        applyDatabaseSnapshot(data);
        return true;
    } catch (e) {
        // A network failure can occur after commit; never retry a mutation automatically.
        throw new Error(e.message + ' If unsure, close the editor and refresh before retrying.');
    } finally {
        warehouseWritePending = false;
        get('workspace').inert = false;
        updateDatabaseStatus();
    }
}

async function saveLayout(next) {
    if (!isAdmin() || !layoutEditing)
        throw new Error('Manager or Admin planning mode required.');
    return warehouseWrite('/api/stockroom/layout', 'PUT', { version: warehouseLayout.version, layout: next });
}

function updateWarehouseOptions() {
    const sel = get('warehouseSelector'), filter = get('goodsWarehouseFilter'), previous = filter.value;
    sel.replaceChildren(...warehouses.map(w => new Option(w.name, w.id)));
    sel.value = String(selectedWarehouseId);
    filter.replaceChildren(new Option('All warehouses', 'all'), ...warehouses.map(w => new Option(w.name, w.id)));
    filter.value = warehouses.some(w => String(w.id) === previous) ? previous : 'all';
}

function getZone(rack) {
    if (!rack)
        return '';
    const item = warehouseLayout.racks.find(r => r.id === rack);
    const zone = item && warehouseLayout.zones.find(z => z.id === item.zoneId);
    const a = goodsLocations.find(a => a.rackId === rack);
    return zone ? (warehouses.find(w => w.id === selectedWarehouseId)?.name || 'Warehouse') + ' / ' + zone.name : a ? a.warehouseName + ' / ' + a.zoneName : 'Unknown zone';
}

function locationPositionText(id, level) {
    const rack = warehouseLayout.racks.find(r => r.id === id);
    const zone = rack && warehouseLayout.zones.find(z => z.id === rack.zoneId);
    return getZone(id) + ' / ' + id + ' · ' + ((rack?.locationType || goodsLocations.find(a => a.rackId === id)?.locationType || zone?.storageType) === 'Floor' ? 'Floor' : 'L' + level);
}

function locationText(goods) {
    if (goods.rack)
        return locationPositionText(goods.rack, goods.level);
    const locations = allocationsFor(goods.id);
    const parts = locations.map(a => locationPositionText(a.rackId, a.level));
    if (unassignedQuantity(goods) > 0 || !parts.length)
        parts.push('Unassigned');
    return parts.join('; ');
}

function locationSummary(goods) {
    if (goods.rack)
        return locationText(goods);
    const locations = allocationsFor(goods.id);
    return locations.length > 1 ? locations.length + ' storage locations' + (unassignedQuantity(goods) > 0 ? ' · Partly unassigned' : '') : locationText(goods);
}
// Load fresh data when a module page opens.



// Physical capacity: cm³ internally, m³ for rack volume display. No guessed legacy sizes.
function hasDimensions(item) {
    return ['lengthCm', 'widthCm', 'heightCm'].every(key => Number.isFinite(item[key]) && item[key] >= 0.1 && item[key] <= 100000);
}

function volume(item) {
    return hasDimensions(item) ? item.lengthCm * item.widthCm * item.heightCm : null;
}
// Format only for display; capacity calculations continue to use cm³.
function cubicCentimetres(value) {
    return value.toLocaleString('en', { maximumFractionDigits: 3 }) + ' cm³';
}

function cubicMetres(value) {
    const m3 = value / 1000000;
    // Keep tiny positive volumes visible instead of rounding them to zero.
    const digits = m3 > 0 && m3 < 0.001 ? 9 : 6;
    return m3.toLocaleString('en', { maximumFractionDigits: digits }) + ' m³';
}

function rackLevels(rack) {
    return rack.levels || 3;
}

function dimensionsText(item) {
    return hasDimensions(item) ? [item.lengthCm, item.widthCm, item.heightCm].join(' × ') + ' cm' : 'Not set';
}

function unitText(goods) {
    const unit = (goods.unit || 'Unit').toLowerCase();
    return goods.qty === 1 ? unit : unit === 'box' ? 'boxes' : unit + 's';
}

function fitsRack(goods, rack) {
    if (!hasDimensions(goods) || !hasDimensions(rack))
        return false;
    // Allow rectangular goods to turn; this is not a packing algorithm.
    const a = [goods.lengthCm, goods.widthCm, goods.heightCm].sort((x, y) => x - y);
    const b = [rack.lengthCm, rack.widthCm, rack.heightCm].sort((x, y) => x - y);
    return a.every((n, i) => n <= b[i]);
}

function levelUsage(rack, level, list = goodsList, excludeID, locations = goodsLocations) {
    let used = 0, unknown = 0;
    for (const a of locations) {
        if (a.rackId !== rack.id || a.level !== level || a.goodsId === excludeID)
            continue;
        const goods = list.find(g => g.id === a.goodsId);
        if (!goods || !hasDimensions(goods))
            unknown++;
        else
            used += volume(goods) * a.qty;
    }
    return { used, unknown };
}

function capacityError(goods, rack, level, list, allowUnknown = false, excludeID, locations = goodsLocations) {
    if (!rack || !Number.isInteger(level) || level < 1 || level > rackLevels(rack))
        return 'Invalid rack or level.';
    if (!goods.qty)
        return '';
    if (!hasDimensions(goods))
        return 'Set the goods dimensions in Goods Management first.';
    if (!hasDimensions(rack))
        return 'Set the physical rack dimensions in Planning mode first.';
    if (!fitsRack(goods, rack))
        return 'A single storage unit is too large for this level.';
    const usage = levelUsage(rack, level, list, excludeID, locations);
    if (usage.unknown && !allowUnknown)
        return 'Some stored goods have no dimensions. Complete their details first.';
    if (usage.used + volume(goods) * goods.qty > volume(rack) + 1e-6)
        return 'Insufficient volume. Known remaining capacity: ' + cubicMetres(Math.max(0, volume(rack) - usage.used)) + '.';
    return '';
}
// Move only the requested quantity; source null means unassigned, destination null means unassign.
function transferLocations(goods, source, destination, qty) {
    if (!Number.isSafeInteger(qty) || qty <= 0)
        throw new Error('Enter a positive whole-number quantity.');
    const same = (a, b) => a && b && a.rackId === b.rackId && a.level === b.level;
    if (same(source, destination) || (!source && !destination))
        throw new Error('Choose a different storage location.');
    const current = source ? allocationsFor(goods.id).find(a => same(a, source)) : null;
    const available = source ? (current ? current.qty : 0) : unassignedQuantity(goods);
    if (qty > available)
        throw new Error('Only ' + available + ' available from this source.');
    const next = goodsLocations.map(a => ({ ...a }));
    if (source)
        next.find(a => a.goodsId === goods.id && same(a, source)).qty -= qty;
    if (destination) {
        const rack = warehouseLayout.racks.find(r => r.id === destination.rackId);
        const restriction = rackStorageRestriction(goods, rack);
        if (restriction)
            throw new Error(restriction);
        const error = capacityError({ ...goods, qty }, rack, destination.level, goodsList);
        if (error)
            throw new Error(error);
        const existing = next.find(a => a.goodsId === goods.id && same(a, destination));
        if (existing)
            existing.qty += qty;
        else
            next.push({ goodsId: goods.id, ...destination, qty });
    }
    return next.filter(a => a.qty > 0);
}

// Location changes require Manager or Admin; totals remain unchanged.
async function saveLocationMove(goodsId, source, destination, qty) {
    if (!requireAdmin())
        return false;
    const goods = goodsList.find(g => g.id === goodsId);
    if (!goods || !layoutReady || !storageReady)
        return false;
    transferLocations(goods, source, destination, qty); // local validation; server checks again
    const at = p => allocationsFor(goodsId).find(a => a.rackId === p.rackId && a.level === p.level)?.qty || 0;
    const sourceWarehouseId = source ? allocationsFor(goodsId).find(a => a.rackId === source.rackId && a.level === source.level)?.warehouseId : null;
    return warehouseWrite('/api/stockroom/locations/move', 'POST', {
        goodsId,
        goodsVersion: goods.version,
        layoutVersion: warehouseLayout.version,
        source,
        destination,
        qty,
        sourceWarehouseId,
        sourceAvailable: source ? at(source) : unassignedQuantity(goods),
        destinationQty: destination ? at(destination) : 0
    });
}
