// Functional areas are independent of storage zones; they never hold goods.
const AREA_COLORS = {
    Walkway: '#64748b',
    'Vehicle Lane': '#d9a021',
    Entrance: '#22a06b',
    'Emergency Exit': '#16835a',
    'Emergency Route': '#16835a',
    Obstacle: '#475569',
    'Loading Area': '#3b82f6'
};

function areaList(layout) {
    return layout.areas || [];
}

async function addFunctionalArea() {
    if (!layoutEditing || warehouseWritePending || !isAdmin())
        return;
    const next = copyLayout(), type = get('newAreaType').value;
    if (!StockroomPlanner.TYPES.includes(type))
        return;
    next.areas = areaList(next);
    let n = 1;
    while (next.areas.some(a => a.id === 'A' + n))
        n++;
    const id = 'A' + n;
    // Prefer useful sizes, but fall back to a single cell for compact rooms.
    const sizes = type === 'Obstacle' ? [[20, 20]] : type === 'Entrance' || type === 'Emergency Exit' ? [[40, 20], [20, 20]] : [[80, 40], [40, 20], [20, 20]];
    for (const [w, h] of sizes)
        for (let y = 0; y + h <= MAP_HEIGHT; y += CELL_SIZE)
            for (let x = 0; x + w <= MAP_WIDTH; x += CELL_SIZE) {
                const item = {
                    id,
                    type,
                    name: type,
                    x,
                    y,
                    w,
                    h
                };
                if (StockroomPlanner.isDoor(item) && !StockroomPlanner.boundaryEdge(item, { w: MAP_WIDTH, h: MAP_HEIGHT }))
                    continue;
                if (next.racks.some(r => overlap(r, item)) || next.areas.some(a => overlap(a, item)))
                    continue;
                next.areas.push(item);
                if (await commitLayout(next, 'Functional area added.')) {
                    selectObject('area', id);
                    setRibbonTab('properties');
                }
                return;
            }
    layoutMessage('No free space for this functional area. Move storage positions or resize the layout first.');
}

function renderFunctionalAreas(map) {
    for (const area of areaList(warehouseLayout)) {
        const el = document.createElement('div');
        el.className = 'layout-object layout-area';
        el.dataset.kind = 'area';
        el.dataset.id = area.id;
        el.dataset.areaType = area.type;
        el.style.setProperty('--area-color', AREA_COLORS[area.type]);
        el.textContent = area.name;
        el.title = area.name + ' · ' + area.type + ' · No storage';
        el.dataset.orientation = area.w >= area.h ? 'horizontal' : 'vertical';
        if (StockroomPlanner.isDoor(area)) {
            el.textContent = '';
            const label = document.createElement('span');
            label.className = 'door-marker-label';
            el.appendChild(label);
            el.setAttribute('aria-label', area.name + ' · ' + area.type);
        }
        el.tabIndex = layoutEditing ? 0 : -1;
        if (layoutEditing) {
            el.setAttribute('role', 'button');
            el.onkeydown = e => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectObject('area', area.id);
                }
            };
            if (!StockroomPlanner.isDoor(area))
                addResizeHandles(el);
        }
        el.classList.toggle('selected-object', layoutEditing && selectedObject?.kind === 'area' && selectedObject.id === area.id);
        positionObject(el, area);
        map.appendChild(el);
    }
}
// A compact, horizontal badge stays inside the map on all four edges.
function doorBadgePosition(area, width, height, zoom, edge) {
    const x = area.x * zoom, y = area.y * zoom, w = area.w * zoom, h = area.h * zoom;
    const bw = 38, bh = 18;
    let left = x + (w - bw) / 2, top = y + (h - bh) / 2;
    if (edge === 'left')
        left = x + 7;
    if (edge === 'right')
        left = x + w - bw - 7;
    if (edge === 'top')
        top = y + 7;
    if (edge === 'bottom')
        top = y + h - bh - 7;
    return {
        left: Math.max(1, Math.min(width * zoom - bw - 1, left)) - x,
        top: Math.max(1, Math.min(height * zoom - bh - 1, top)) - y,
        hide: width * zoom < bw + 2 || height * zoom < bh + 2
    };
}

function positionDoorMarker(el, area, width, height) {
    if (!StockroomPlanner.isDoor(area))
        return;
    const label = el.querySelector('.door-marker-label');
    if (!label)
        return;
    const edge = StockroomPlanner.boundaryEdge(area, { w: width, h: height });
    el.dataset.edge = edge || 'legacy';
    label.textContent = area.type === 'Emergency Exit' ? 'EXIT' : 'ENTRY';
    el.title = area.name + ' · ' + area.type + ' · No storage' + (!edge ? ' · Move to warehouse boundary' : '');
    const p = doorBadgePosition(area, width, height, mapZoom, edge);
    label.style.left = p.left + 'px';
    label.style.top = p.top + 'px';
    label.hidden = p.hide;
}

function updateAreaProperties(item) {
    get('areaName').value = item.name;
    get('areaType').value = item.type;
}

function updateCapacityView() {
    const mode = get('warehouseMapView').value || 'classification';
    const map = get('warehouseMap');
    map.dataset.view = mode;
    const capacityLegend = get('capacityMapLegend');
    capacityLegend.hidden = mode !== 'capacity';
    const available = mode === 'available';
    get('availableMapLegend').hidden = !available;
    get('spaceOverview').hidden = !available || layoutEditing;
    get('quickAvailableSpace').hidden = layoutEditing;
    get('quickAvailableSpace').setAttribute('aria-pressed', String(available));
    get('layoutMapLegend').hidden = mode !== 'layout';
    get('toggleRackLegend').hidden = mode !== 'classification';
    if (mode !== 'classification') {
        get('rackColorLegend').hidden = true;
        get('toggleRackLegend').setAttribute('aria-expanded', 'false');
    }
    let used = 0, total = 0, unknown = 0;
    const spaces = [];
    const goods = new Map(goodsList.map(g => [g.id, g]));
    const alloc = new Map();
    for (const a of goodsLocations) {
        if (!alloc.has(a.rackId))
            alloc.set(a.rackId, []);
        alloc.get(a.rackId).push(a);
    }
    const elements = new Map(Array.from(map.querySelectorAll('.layout-rack')).map(e => [e.dataset.id, e]));
    for (const r of warehouseLayout.racks) {
        const c = StockroomPlanner.capacity(r, goods, alloc.get(r.id) || []);
        if (c.known) {
            used += c.used;
            total += c.total;
        } else
            unknown++;
        const el = elements.get(r.id);
        if (el)
            el.classList.remove('space-dimmed');
        if (available) {
            const space = storageReady ? StockroomPlanner.freeCapacity(r, goods, alloc.get(r.id) || []) : { known: false, reason: 'Database disconnected' };
            spaces.push({ rack: r, space });
            if (el) {
                const info = StockroomPlanner.spaceStyle(space);
                el.style.setProperty('--rack-type-color', info.color);
                el.querySelector('.rack-type-label').textContent = info.label;
                el.title = r.id + ' · ' + (space.known ? cubicMetres(space.remaining) + ' free · ' + info.label + (space.overfull ? ' · Overfilled level' : '') : space.reason);
                el.dataset.rackHandling = el.title;
                el.classList.toggle('space-dimmed', !layoutEditing && !StockroomPlanner.spaceMatches(space, get('spaceFilter').value));
            }
            continue;
        }
        if (!el || mode === 'classification')
            continue;
        const info = mode === 'capacity' ? StockroomPlanner.capacityStyle(c) : { color: isFloor(r) ? '#d97706' : '#3b82f6', label: isFloor(r) ? 'Floor' : 'Rack' };
        el.style.setProperty('--rack-type-color', info.color);
        el.querySelector('.rack-type-label').textContent = info.label;
        el.title = r.id + ' · ' + info.label + (mode === 'capacity' && !c.known ? ' · ' + c.reason : '');
        el.dataset.rackHandling = info.label;
    }
    if (available)
        renderAvailableSpace(spaces);
    get('capacityMapSummary').textContent = (total ? `${cubicMetres(used)} / ${cubicMetres(total)} · ${Number((used / total * 100).toFixed(1))}% of measured storage` : 'No measured storage capacity') + ' · ' + unknown + ' of ' + warehouseLayout.racks.length + ' positions unknown. Volume estimate, not a packing or weight check.';
}

function renderAvailableSpace(spaces) {
    const filter = get('spaceFilter').value;
    const shown = spaces.filter(({ space }) => StockroomPlanner.spaceMatches(space, filter)).sort((a, b) => Number(b.space.known) - Number(a.space.known) || (b.space.remaining || 0) - (a.space.remaining || 0) || a.rack.id.localeCompare(b.rack.id, 'en', { numeric: true }));
    const known = spaces.filter(({ space }) => space.known), available = known.filter(({ space }) => space.remaining > 0);
    const free = known.reduce((sum, { space }) => sum + space.remaining, 0);
    get('spaceMapSummary').textContent = `${shown.length} / ${spaces.length} positions shown · ${available.length} with space · ${known.length ? cubicMetres(free) + ' known free' : 'No measured free volume'} · ${spaces.length - known.length} unknown` + (!storageReady ? ' · Database disconnected' : '');
    if (layoutEditing)
        return;
    const rows = get('spaceOverviewRows');
    rows.replaceChildren();
    get('spaceOverviewEmpty').hidden = shown.length > 0;
    for (const { rack, space } of shown) {
        const row = document.createElement('tr');
        const location = document.createElement('td'), label = document.createElement('b'), zone = document.createElement('small');
        label.textContent = storageLabel(rack) + ' ' + rack.id;
        zone.textContent = storageZone(rack)?.name || 'Unknown zone';
        zone.className = 'muted';
        location.append(label, zone);
        const total = document.createElement('td'), detail = document.createElement('small');
        total.textContent = space.known ? cubicMetres(space.remaining) : 'Unknown';
        detail.className = 'muted';
        detail.textContent = space.known ? StockroomPlanner.spaceStyle(space).label + (space.overfull ? ' · Overfilled level' : '') : space.reason;
        total.append(detail);
        const largest = document.createElement('td');
        largest.textContent = space.known && space.largest > 0 ? levelLabel(rack, space.bestLevel) + ' · ' + cubicMetres(space.largest) : '—';
        const actions = document.createElement('td'), inspect = document.createElement('button');
        inspect.type = 'button';
        inspect.textContent = 'Inspect';
        inspect.onclick = () => selectLocatedRack(rack.id);
        actions.append(inspect);
        if (isAdmin() && space.known && space.remaining > 0 && storageReady && layoutReady) {
            const store = document.createElement('button');
            store.type = 'button';
            store.className = 'primary';
            store.textContent = 'Store / move';
            store.onclick = () => {
                selectLocatedRack(rack.id);
                filterRackLevel(String(space.bestLevel));
                openRackAssignment();
                if (!get('rackAssignForm').hidden)
                    get('rackAssignForm').scrollIntoView({ block: 'nearest' });
            };
            actions.append(store);
        }
        row.append(location, total, largest, actions);
        rows.append(row);
    }
}

function changeWarehouseMapView() {
    updateRackColors();
    updateMapLocator();
    updateZoneFilter();
}

function initPlannerTools() {
    get('addFunctionalArea').onclick = addFunctionalArea;
    const areaIcons = {
        Walkway: 'walkway',
        'Vehicle Lane': 'vehicle',
        Entrance: 'entrance',
        'Emergency Exit': 'exit',
        'Emergency Route': 'route',
        Obstacle: 'obstacle',
        'Loading Area': 'loading'
    };
    const updateAreaIcon = () => setWarehouseTool(get('addFunctionalArea'), areaIcons[get('newAreaType').value] || 'area', 'Add area');
    get('newAreaType').addEventListener('change', updateAreaIcon);
    updateAreaIcon();
    get('warehouseMapView').onchange = changeWarehouseMapView;
    get('spaceFilter').onchange = changeWarehouseMapView;
    get('quickAvailableSpace').onclick = () => {
        if (layoutEditing)
            return;
        const view = get('warehouseMapView');
        view.value = view.value === 'available' ? 'classification' : 'available';
        if (view.value === 'available') {
            get('spaceFilter').value = 'all';
            get('zoneMapFilter').value = 'All';
            get('storageMapFilter').value = 'All';
            locatedGoodsId = '';
            suitableGoodsId = '';
        }
        setRibbonTab('view');
        changeWarehouseMapView();
    };
}
