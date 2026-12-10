// Warehouse icons share one local SVG sprite. Labels remain readable without SVG.
function setWarehouseTool(button, icon, label) {
    const use = button.querySelector?.('use'), text = button.querySelector?.('.tool-label');
    if (use)
        use.setAttribute('href', '/stockroom/assets/icons.svg?v=1#' + icon);
    if (text)
        text.textContent = label;
    else
        button.textContent = label;
}

function warehouseToolIcon(icon) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'), use = document.createElementNS(ns, 'use');
    svg.setAttribute('class', 'tool-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    use.setAttribute('href', '/stockroom/assets/icons.svg?v=1#' + icon);
    svg.append(use);
    return svg;
}
// Warehouse module: preset rack layout and storage assignment.
let activeRack = '';
let locatedGoodsId = '';

// Show the selected rack below the map, in cards or a spreadsheet-style table.
let rackView = 'cards';
let rackLevelFilter = 'all';
let previousAssignmentKey = '';
let pendingRackAssignment = null;
let retrievingGoods = false;

// Rack colors reflect an assigned handling type when configured; otherwise they
// show the goods currently stored. Server-side rules enforce restrictions.
const RACK_HANDLING_COLORS = Object.freeze({
    'Normal': '#22a06b',
    'Fragile': '#3b82f6',
    'Flammable': '#f59e0b',
    'Explosive': '#ef4444',
    'High value': '#8b5cf6',
    'Expired': '#6b7280',
    'Mixed': '#64748b',
    'Empty': '#94a3b8'
});
const HANDLING_TYPES = StockroomClassification.TYPES;
let suitableGoodsId = '';
let ribbonTab = 'find';

// Storage types and toolbar controls
function storageType(zone) {
    return zone?.storageType || 'Rack';
}

function storageZone(rack, layout = warehouseLayout) {
    return layout.zones.find(z => z.id === rack?.zoneId);
}

function isFloor(rack, layout = warehouseLayout) {
    return !!rack && (rack.locationType || storageType(storageZone(rack, layout))) === 'Floor';
}

function acceptsStorage(zone, type) {
    return storageType(zone) === 'Flexible' || storageType(zone) === type;
}

function storageLabel(rack) {
    return isFloor(rack) ? 'Floor space' : 'Rack';
}

function levelLabel(rack, level) {
    return isFloor(rack) ? 'Floor' : 'Level ' + level;
}

function setRibbonTab(tab) {
    if (layoutEditing && tab === 'find')
        tab = 'layout';
    if (!layoutEditing && ['warehouse', 'layout', 'properties'].includes(tab))
        tab = 'find';
    if (tab === 'warehouse' && !isSystemAdmin())
        tab = layoutEditing ? 'layout' : 'find';
    ribbonTab = tab;
    if (tab !== 'warehouse') {
        closeWarehouseSize();
        get('createWarehouseForm').hidden = true;
    }
    updateRibbon();
}

function updateRibbon() {
    if (ribbonTab === 'warehouse' && (!layoutEditing || !isSystemAdmin()))
        ribbonTab = layoutEditing ? 'layout' : 'find';
    const item = objectIn(warehouseLayout, selectedObject);
    const selected = layoutEditing && item;
    const isZone = selected && selectedObject.kind === 'zone';
    const isArea = selected && selectedObject.kind === 'area';
    const zone = selected && !isArea && (isZone ? item : storageZone(item));
    const classification = ribbonTab === 'classification';
    const properties = ribbonTab === 'properties';
    const ribbon = get('warehouseRibbon');
    for (const button of ribbon.querySelectorAll('[data-ribbon-tab]')) {
        button.hidden = button.hasAttribute('data-planning-tab') && !layoutEditing || button.hasAttribute('data-storage-tab') && layoutEditing || button.hasAttribute('data-system-admin-only') && !isSystemAdmin();
        button.setAttribute('aria-pressed', String(button.dataset.ribbonTab === ribbonTab));
    }
    for (const panel of ribbon.querySelectorAll('[data-ribbon-panel]'))
        panel.hidden = panel.dataset.ribbonPanel !== ribbonTab;
    get('ribbonHistory').hidden = !layoutEditing;
    get('ribbonSnap').hidden = !layoutEditing;
    get('ribbonSelection').textContent = selected ? (isArea ? item.name + ' · Functional area' : isZone ? item.name + ' · ' + storageType(item) : storageLabel(item) + ' ' + item.id) : layoutEditing ? 'Warehouse selected' : activeRack ? 'Selected: ' + activeRack : 'Select a storage position';
    get('layoutProperties').hidden = !(selected && (properties || (classification && !isArea)));
    get('ribbonGeometry').hidden = !properties;
    get('rackCapacityFields').hidden = !properties || !selected || !!isZone || !!isArea;
    get('zoneClassificationFields').hidden = !classification || !isZone;
    get('rackClassificationFields').hidden = !classification || !selected || !!isZone || !!isArea;
    get('ribbonPropertiesHint').hidden = !!selected;
    get('ribbonClassificationHint').hidden = !layoutEditing || !!selected && !isArea;
    get('addRack').disabled = !!zone && !acceptsStorage(zone, 'Rack') || !warehouseLayout.zones.some(z => acceptsStorage(z, 'Rack'));
    get('addFloor').disabled = !!zone && !acceptsStorage(zone, 'Floor') || !warehouseLayout.zones.some(z => acceptsStorage(z, 'Floor'));
    get('warehouseSelector').disabled = warehouseWritePending || !storageReady;
    get('warehouseSwitchHint').hidden = !layoutEditing;
    updateEditorTools();
    for (const id of ['newWarehouse', 'manageWarehouses', 'renameWarehouse', 'archiveWarehouse', 'deleteWarehouse', 'warehouseHistory', 'warehouseSizeButton'])
        get(id).disabled = !layoutEditing || warehouseWritePending || !storageReady || !isSystemAdmin();
}

// Location classification and suitable locations
function rackStorageRestriction(goods, rack, layout = warehouseLayout) {
    if (!goods || !rack)
        return '';
    return StockroomClassification.restriction(goods.status, layout.zones.find(z => z.id === rack.zoneId), rack);
}

function updateZoneFilter() {
    const selected = goodsList.find(g => g.id === suitableGoodsId);
    if (suitableGoodsId && !selected) {
        suitableGoodsId = '';
        get('zoneMapFilter').value = 'All';
    }
    if (selected)
        get('zoneMapFilter').value = selected.status;
    const filter = get('zoneMapFilter').value, storage = get('storageMapFilter').value;
    get('zoneFilterTools').hidden = layoutEditing;
    get('zoneMapFilter').disabled = layoutEditing;
    const zones = warehouseLayout.zones, racks = warehouseLayout.racks;
    const matchesStorage = z => storage === 'All' || acceptsStorage(z, storage);
    const zoneMatches = z => matchesStorage(z) && StockroomClassification.zoneMatches(z, racks, filter);
    const rackMatches = r => {
        const z = zones.find(z => z.id === r.zoneId);
        return !!z && (storage === 'All' || (isFloor(r) ? 'Floor' : 'Rack') === storage) && StockroomClassification.rackMatches(z, r, filter);
    };
    for (const el of get('warehouseMap').querySelectorAll('.layout-object')) {
        const match = el.dataset.kind === 'area' ? true : el.dataset.kind === 'zone' ? zones.some(z => z.id === el.dataset.id && zoneMatches(z)) : racks.some(r => r.id === el.dataset.id && rackMatches(r));
        el.classList.toggle('classification-dimmed', !layoutEditing && !match && !el.classList.contains('located-rack'));
    }
    const goods = selected;
    get('zoneFilterCount').textContent = zones.filter(zoneMatches).length + ' / ' + zones.length + ' zones · ' + racks.filter(rackMatches).length + ' / ' + racks.length + ' locations' + (goods ? ' · ' + goods.name + ' (' + goods.status + ')' : '');
}

function findSuitableRacks() {
    const goods = goodsList.find(g => g.id === get('mapGoodsSelect').value);
    if (!goods || layoutEditing)
        return;
    locatedGoodsId = '';
    suitableGoodsId = goods.id;
    closeRackAssignment();
    activeRack = '';
    rackLevelFilter = 'all';
    get('zoneMapFilter').value = goods.status;
    get('storageMapFilter').value = 'All';
    setRibbonTab('classification');
    refreshRack();
    get('zoneFilterTools').scrollIntoView({ block: 'nearest' });
}

function rackHandlingInfo(rackId) {
    const rack = warehouseLayout.racks.find(r => r.id === rackId);
    if (rack && rack.assignedType)
        return {
            label: rack.assignedType,
            color: RACK_HANDLING_COLORS[rack.assignedType] || '#64748b',
            detail: 'Assigned: ' + rack.assignedType
        };
    const types = [...new Set(rackGoods(rackId)
        .filter(goods => goods.qty > 0)
        .map(goods => {
            // Database stores "High value"; accept legacy capitalization too.
            const status = String(goods.status || 'Normal').trim();
            return Object.keys(RACK_HANDLING_COLORS).find(type =>
                type.toLowerCase() === status.toLowerCase()) || 'Unknown';
        }))].sort();
    const label = types.length === 0 ? 'Empty' : types.length > 1 ? 'Mixed' : types[0];
    return {
        label,
        color: RACK_HANDLING_COLORS[label] || '#64748b',
        detail: label === 'Mixed' ? `Mixed: ${types.join(', ')}` : label
    };
}
// Reapply after the server supplies a new snapshot, and immediately after a move.
function updateRackColors() {
    const map = get('warehouseMap');
    for (const element of map.querySelectorAll('.layout-rack')) {
        const info = rackHandlingInfo(element.dataset.id);
        element.style.setProperty('--rack-type-color', info.color);
        element.dataset.rackHandling = info.detail;
        element.classList.add('rack-coded');
        const label = element.querySelector('.rack-type-label');
        if (label)
            label.textContent = info.label;
        element.title = `${storageLabel(warehouseLayout.racks.find(r => r.id === element.dataset.id))} ${element.dataset.id} · ${info.detail}`;
    }
    updateCapacityView();
}

// Selected location and stored goods
function refreshRack() {
    if (activeRack && !warehouseLayout.racks.some(rack => rack.id === activeRack))
        activeRack = '';
    const panel = get('rackPanel');
    const cards = get('rackDetails');
    const rows = get('rackTableBody');
    const empty = get('rackEmpty');
    panel.hidden = layoutEditing;
    cards.replaceChildren();
    rows.replaceChildren();
    get('rackClear').hidden = !activeRack;
    updateRibbon();
    get('rackAdd').hidden = !activeRack || !isAdmin();
    get('rackRetrieve').hidden = !activeRack || !isAdmin();
    get('rackRetrieve').disabled = !storageReady || !layoutReady || !rackGoods(activeRack).length;
    get('rackAdd').disabled = !storageReady || !layoutReady;
    if (layoutEditing || !activeRack)
        closeRackAssignment();
    else if (!get('rackAssignForm').hidden)
        refreshRackChoices();
    get('rackTitle').textContent = activeRack ? storageLabel(warehouseLayout.racks.find(r => r.id === activeRack)) + ' ' + activeRack : 'Stored goods';
    const allItems = rackGoods(activeRack);
    const rack = warehouseLayout.racks.find(r => r.id === activeRack);
    updateRackLevelFilter(rack);
    const items = allItems.filter(g => rackLevelFilter === 'all' || g.level === Number(rackLevelFilter));
    items.sort((a, b) => Number(a.level) - Number(b.level) || a.name.localeCompare(b.name));
    const units = allItems.reduce((total, goods) => total + goods.qty, 0);
    get('rackSummary').textContent = activeRack
        ? getZone(activeRack) + ' · ' + new Set(allItems.map(g => g.id)).size + ' goods types · ' + units + ' units'
        : 'Select a rack on the map to see its goods.';
    renderCapacitySummary();
    empty.hidden = items.length > 0;
    empty.textContent = !activeRack ? 'No storage position selected.' : rackLevelFilter === 'all' ? 'No goods stored in this location.' : 'No goods stored on Level ' + rackLevelFilter + '.';
    get('rackLevelCount').textContent = new Set(items.map(g => g.id)).size + ' goods types · ' + items.reduce((sum, g) => sum + g.qty, 0) + ' units';
    cards.hidden = !items.length || rackView === 'table';
    cards.classList.toggle('list-view', rackView === 'rows');
    get('rackRowView').setAttribute('aria-pressed', String(rackView === 'rows'));
    get('rackTableWrap').hidden = !items.length || rackView !== 'table';
    get('rackCardView').setAttribute('aria-pressed', String(rackView === 'cards'));
    get('rackTableView').setAttribute('aria-pressed', String(rackView === 'table'));
    updateRackColors();
    for (const element of get('warehouseMap').querySelectorAll('.layout-rack')) {
        const active = !layoutEditing && element.dataset.id === activeRack;
        element.classList.toggle('active-rack', active);
        if (layoutEditing)
            element.removeAttribute('aria-pressed');
        else
            element.setAttribute('aria-pressed', String(active));
    }
    updateMapLocator();
    updateZoneFilter();
    for (const goods of items) {
        if (rackView === 'table')
            rows.appendChild(createGoodsRow(goods, true));
        else
            cards.appendChild(createCard(goods));
    }
}

// Find all rack locations for a goods record. This is a read-only map filter.
// Find goods on the warehouse map
function refreshMapGoodsChoices() {
    const select = get('mapGoodsSelect');
    const previous = select.value;
    const query = get('mapGoodsQuery').value.trim().toLowerCase();
    const matching = goodsList.filter(g => (g.id + ' ' + g.name + ' ' + g.category + ' ' + locationText(g)).toLowerCase().includes(query));
    matching.sort((a, b) => a.name.localeCompare(b.name));
    select.replaceChildren(new Option('Select goods', ''));
    for (const g of matching)
        select.add(new Option(g.id + ' · ' + g.name, g.id));
    select.value = matching.some(g => g.id === previous) ? previous : matching.length === 1 ? matching[0].id : '';
    get('mapSearchCount').textContent = matching.length + ' matching goods';
    select.disabled = !matching.length;
    get('mapLocateButton').disabled = !select.value;
    get('mapSuitableButton').disabled = !select.value;
}

function mapAllocations(id) {
    return allocationsFor(id).filter(a => warehouseLayout.racks.some(r => r.id === a.rackId));
}

function updateMapLocator() {
    get('mapLocator').hidden = layoutEditing;
    refreshMapGoodsChoices();
    const goods = goodsList.find(g => g.id === locatedGoodsId);
    if (!goods)
        locatedGoodsId = '';
    const locations = goods && !layoutEditing ? mapAllocations(goods.id) : [];
    const rackIds = [...new Set(locations.map(a => a.rackId))];
    for (const element of get('warehouseMap').querySelectorAll('.layout-rack')) {
        const matches = rackIds.includes(element.dataset.id);
        element.classList.toggle('located-rack', matches);
        element.setAttribute('aria-label', storageLabel(warehouseLayout.racks.find(r => r.id === element.dataset.id)) + ' ' + element.dataset.id + ' — ' + (element.dataset.rackHandling || 'Unknown') + (matches ? ' — contains ' + goods.name : ''));
    }
    get('mapLocateResult').hidden = !goods || layoutEditing;
    if (!goods || layoutEditing)
        return;
    get('mapLocateTitle').textContent = goods.name + ' · ' + goods.id;
    const missing = allocationsFor(goods.id).length - locations.length;
    const mapped = locations.reduce((sum, a) => sum + a.qty, 0);
    get('mapLocateSummary').textContent = (rackIds.length ? rackIds.length + ' matching locations · ' + mapped + ' ' + unitText({ ...goods, qty: mapped }) + ' located' : 'No storage locations found on the map') + ' · ' + unassignedQuantity(goods) + ' unassigned' + (missing ? ' · ' + missing + ' allocation(s) in other warehouses' : '');
    const links = get('mapLocateRacks');
    links.replaceChildren();
    for (const id of rackIds) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'map-result-rack';
        button.dataset.locatedRack = id;
        const details = locations.filter(a => a.rackId === id).sort((a, b) => a.level - b.level);
        button.textContent = id + ' · ' + getZone(id) + ' · ' + details.map(a => levelLabel(warehouseLayout.racks.find(r => r.id === id), a.level) + ': ' + a.qty + ' ' + unitText({ ...goods, qty: a.qty })).join(' / ');
        button.setAttribute('aria-pressed', String(activeRack === id));
        button.onclick = function() {
            selectLocatedRack(id);
        };
        links.appendChild(button);
    }
    for (const w of warehouses.filter(w => w.id !== selectedWarehouseId)) {
        const remote = allocationsFor(goods.id).filter(a => a.warehouseId === w.id);
        if (!remote.length)
            continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'map-result-rack';
        button.textContent = w.name + ' · ' + remote.reduce((sum, a) => sum + a.qty, 0) + ' ' + unitText(goods) + ' → Open warehouse';
        button.onclick = () => switchWarehouse(w.id, goods.id);
        links.appendChild(button);
    }
    get('mapLocateLegend').hidden = !rackIds.length;
}

function selectLocatedRack(id) {
    closeRackAssignment();
    activeRack = id;
    rackLevelFilter = 'all';
    refreshRack();
    const element = Array.from(get('warehouseMap').querySelectorAll('.layout-rack')).find(e => e.dataset.id === id);
    if (element) {
        element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        element.focus({ preventScroll: true });
    }
}

function locateGoodsOnMap(id) {
    if (!layoutEditing)
        setRibbonTab('find');
    const goods = goodsList.find(g => g.id === id);
    if (!goods)
        return;
    if (currentPage !== 'planning')
        navigate('planning');
    else
        closeDrawer();
    if (layoutEditing) {
        pendingRackAssignment = null;
        toggleLayoutEdit();
    }
    closeRackAssignment();
    suitableGoodsId = '';
    get('zoneMapFilter').value = 'All';
    get('storageMapFilter').value = 'All';
    locatedGoodsId = id;
    get('mapGoodsQuery').value = '';
    refreshMapGoodsChoices();
    get('mapGoodsSelect').value = id;
    const first = mapAllocations(id)[0];
    if (!first) {
        const other = allocationsFor(id).find(a => warehouses.some(w => w.id === a.warehouseId));
        if (other && other.warehouseId !== selectedWarehouseId) {
            switchWarehouse(other.warehouseId, id);
            return;
        }
    }
    activeRack = first ? first.rackId : '';
    rackLevelFilter = 'all';
    if (first)
        selectLocatedRack(first.rackId);
    else
        refreshRack();
    get('mapLocator').scrollIntoView({ block: 'start' });
}

function clearMapLocator() {
    locatedGoodsId = '';
    suitableGoodsId = '';
    get('zoneMapFilter').value = 'All';
    get('storageMapFilter').value = 'All';
    get('mapGoodsQuery').value = '';
    get('mapGoodsSelect').value = '';
    refreshRack();
}

// The level filter affects only the displayed rack contents, never the stock.
// Store, retrieve and move goods
function updateRackLevelFilter(rack) {
    const select = get('rackLevelFilter');
    get('rackLevelToolbar').hidden = !rack || layoutEditing || isFloor(rack);
    if (!rack || isFloor(rack) || Number(rackLevelFilter) > rackLevels(rack))
        rackLevelFilter = 'all';
    select.replaceChildren(new Option('All levels', 'all'));
    if (rack) {
        for (let i = 1; i <= rackLevels(rack); i++)
            select.add(new Option(levelLabel(rack, i), String(i)));
    }
    select.value = rackLevelFilter;
}

function filterRackLevel(value) {
    rackLevelFilter = value;
    refreshRack();
}

// Assign existing goods directly to the selected rack.
function closeRackAssignment() {
    get('rackAssignForm').hidden = true;
    retrievingGoods = false;
}
// Search and filter existing inventory before assigning a rack.
function refreshRackChoices() {
    const select = get('rackGoodsSelect'), previous = select.value;
    const query = get('rackGoodsSearch').value.trim().toLowerCase(), filter = get('rackLocationFilter').value;
    const rack = warehouseLayout.racks.find(r => r.id === activeRack);
    const matching = goodsList.filter(g => {
        // Match search and stock filters first. Incompatible goods remain visible for inspection.
        if (![g.id, g.name, g.category, locationText(g)].join(' ').toLowerCase().includes(query))
            return false;
        if (filter === 'unassigned')
            return unassignedQuantity(g) > 0;
        if (filter === 'assigned')
            return allocatedQuantity(g.id) > 0;
        if (filter === 'current')
            return allocationsFor(g.id).some(a => a.rackId === activeRack);
        return g.qty > 0;
    }).sort((a, b) => Number(!retrievingGoods && !!rackStorageRestriction(a, rack)) - Number(!retrievingGoods && !!rackStorageRestriction(b, rack)) || Number(unassignedQuantity(b) > 0) - Number(unassignedQuantity(a) > 0) || a.name.localeCompare(b.name));
    select.replaceChildren();
    for (const g of matching) {
        const blocked = !retrievingGoods && rackStorageRestriction(g, rack);
        select.add(new Option(g.id + ' · ' + g.name + ' · ' + g.status + ' — ' + unassignedQuantity(g) + ' unassigned / ' + g.qty + ' total' + (blocked ? ' · Incompatible' : ''), g.id));
    }
    // Fit the result list to its contents, up to five visible rows.
    select.size = Math.max(1, Math.min(5, matching.length));
    select.value = matching.some(g => g.id === previous) ? previous : matching.length === 1 ? matching[0].id : '';
    select.disabled = !matching.length;
    if (!matching.length)
        select.add(new Option('No matching goods', ''));
    const compatible = matching.filter(g => !rackStorageRestriction(g, rack)).length;
    get('rackSearchCount').textContent = matching.length + (retrievingGoods ? ' matching stored goods' : ' matching goods · ' + compatible + ' classification-compatible · ' + (matching.length - compatible) + ' incompatible') + ' · ' + matching.filter(g => unassignedQuantity(g) > 0).length + ' with unassigned stock';
    updateRackChoice();
}

function chosenSource() {
    const value = get('rackSource').value;
    return value && value !== 'unassigned' ? JSON.parse(value) : null;
}

function updateRackChoice() {
    const goods = goodsList.find(g => g.id === get('rackGoodsSelect').value);
    const source = get('rackSource'), previous = source.value;
    const sameGoods = goods && previousAssignmentKey.startsWith(activeRack + '|' + goods.id + '|');
    source.replaceChildren();
    const rack = warehouseLayout.racks.find(r => r.id === activeRack);
    const blocked = !retrievingGoods && !!rackStorageRestriction(goods, rack);
    if (goods && !blocked) {
        if (!retrievingGoods && unassignedQuantity(goods) > 0)
            source.add(new Option('Unassigned · ' + unassignedQuantity(goods) + ' available', 'unassigned'));
        for (const a of allocationsFor(goods.id).filter(a => warehouses.some(w => w.id === a.warehouseId) && (!retrievingGoods || a.rackId === activeRack)))
            source.add(new Option(getZone(a.rackId) + ' / ' + a.rackId + ' · L' + a.level + ' · ' + a.qty + ' available', JSON.stringify({ rackId: a.rackId, level: a.level })));
        if (sameGoods && Array.from(source.options).some(o => o.value === previous))
            source.value = previous;
        else if (get('rackLocationFilter').value === 'current') {
            const a = allocationsFor(goods.id).find(a => a.rackId === activeRack);
            if (a)
                source.value = JSON.stringify({ rackId: a.rackId, level: a.level });
        }
    }
    get('rackCurrentLocation').textContent = goods ? 'Status: ' + goods.status + ' · Total: ' + goods.qty + ' · Allocated: ' + allocatedQuantity(goods.id) + ' · Unassigned: ' + unassignedQuantity(goods) : 'Select a goods record.';
    updateSource();
}
// Reuse the existing classification map filter, not a new allocation workflow.
function findAssignmentLocations() {
    const goods = goodsList.find(g => g.id === get('rackGoodsSelect').value);
    if (!goods || retrievingGoods || layoutEditing || !storageReady || !layoutReady)
        return;
    get('mapGoodsQuery').value = '';
    refreshMapGoodsChoices();
    get('mapGoodsSelect').value = goods.id;
    get('warehouseMapView').value = 'classification';
    findSuitableRacks();
}

function updateSource() {
    const goods = goodsList.find(g => g.id === get('rackGoodsSelect').value), source = chosenSource();
    const available = goods && get('rackSource').value ? (source ? allocationsFor(goods.id).find(a => a.rackId === source.rackId && a.level === source.level)?.qty || 0 : unassignedQuantity(goods)) : 0;
    const key = goods ? activeRack + '|' + goods.id + '|' + get('rackSource').value : '';
    get('rackQuantity').max = available;
    if (key !== previousAssignmentKey || !available)
        get('rackQuantity').value = available > 0 ? 1 : '';
    previousAssignmentKey = key;
    get('rackSource').disabled = !goods || !available;
    get('rackAvailable').textContent = goods ? available + ' available from source' : '';
    get('rackQuantity').disabled = !available;
    get('rackRemove').hidden = !source || source.rackId !== activeRack;
    get('rackRemove').disabled = !available;
    get('rackSave').disabled = !available || !storageReady || !layoutReady;
    get('rackAssignError').textContent = '';
    updateAssignmentCapacity();
}

function openRackAssignment(retrieve = false) {
    if (!requireAdmin())
        return;
    if (!activeRack || layoutEditing || !storageReady || !layoutReady)
        return;
    previousAssignmentKey = '';
    get('rackAssignForm').reset();
    retrievingGoods = retrieve === true;
    get('rackLocationFilter').disabled = retrievingGoods;
    if (retrievingGoods)
        get('rackLocationFilter').value = 'current';
    get('destinationLevelField').hidden = retrievingGoods;
    get('rackLevel').disabled = retrievingGoods;
    get('rackSave').hidden = retrievingGoods;
    get('rackRemove').textContent = retrievingGoods ? 'Retrieve quantity' : 'Unassign quantity';
    const rack = warehouseLayout.racks.find(r => r.id === activeRack);
    get('rackLevel').replaceChildren();
    for (let i = 1; i <= rackLevels(rack); i++)
        get('rackLevel').add(new Option(levelLabel(rack, i), i));
    if (rackLevelFilter !== 'all')
        get('rackLevel').value = rackLevelFilter;
    get('rackGoodsSelect').selectedIndex = -1;
    get('rackAssignTitle').textContent = retrievingGoods ? 'Retrieve goods from ' + activeRack + ' to unassigned' : 'Store / move goods to ' + activeRack;
    get('rackAssignForm').hidden = false;
    if (!retrievingGoods)
        get('rackLocationFilter').value = 'all';
    refreshRackChoices();
    if (!retrievingGoods && Array.from(get('rackGoodsSelect').options).some(o => o.value === suitableGoodsId)) {
        get('rackGoodsSelect').value = suitableGoodsId;
        updateRackChoice();
    }
    get('rackGoodsSearch').focus();
}

async function saveRackAssignment(remove) {
    if (!requireAdmin())
        return;
    const goods = goodsList.find(g => g.id === get('rackGoodsSelect').value), source = chosenSource();
    const qty = Number(get('rackQuantity').value), level = Number(get('rackLevel').value);
    if (warehouseWritePending || !goods || layoutEditing || !layoutReady || !storageReady || !activeRack)
        return;
    if (retrievingGoods && !remove)
        return;
    if (remove && (!source || source.rackId !== activeRack))
        return;
    if (!remove) {
        const restriction = rackStorageRestriction(goods, warehouseLayout.racks.find(r => r.id === activeRack));
        if (restriction) {
            get('rackAssignError').textContent = restriction;
            return;
        }
    }
    try {
        const from = source && allocationsFor(goods.id).find(a => a.rackId === source.rackId && a.level === source.level);
        if (!remove && from && from.warehouseId !== selectedWarehouseId && !window.confirm('Transfer ' + qty + ' ' + goods.unit + ' from ' + from.warehouseName + ' / ' + source.rackId + ' to ' + (warehouses.find(w => w.id === selectedWarehouseId)?.name || 'current warehouse') + ' / ' + activeRack + '? Confirm only when the physical stock is ready to be recorded at the destination.'))
            return;
        if (!await saveLocationMove(goods.id, source, remove ? null : { rackId: activeRack, level }, qty))
            throw new Error('Could not save. No changes were made.');
        closeRackAssignment();
        refreshRack();
        displayGoods();
        showToast(remove ? 'Goods retrieved to unassigned stock.' : from && from.warehouseId !== selectedWarehouseId ? 'Warehouse transfer recorded.' : 'Storage quantity saved.');
    } catch (error) {
        get('rackAssignError').textContent = error.message;
    }
}

let mapZoom = 1;
let layoutEditing = false;
let selectedObject = null;
let drag = null;
// Only layout edits are recorded. Stock quantities and assignments are never undone.
const LAYOUT_HISTORY_LIMIT = 30;
const undoLayouts = [];
const redoLayouts = [];

// Layout history and validation
function updateLayoutHistoryButtons() {
    get('undoLayout').disabled = !layoutEditing || !undoLayouts.length;
    get('redoLayout').disabled = !layoutEditing || !redoLayouts.length;
}

function clearLayoutHistory() {
    undoLayouts.length = 0;
    redoLayouts.length = 0;
    updateLayoutHistoryButtons();
}

async function changeLayoutHistory(undo) {
    if (!requireAdmin())
        return;
    if (warehouseWritePending || !layoutEditing || currentPage !== 'planning')
        return;
    if (drag)
        cancelDrag();
    closeResizePanel();
    const from = undo ? undoLayouts : redoLayouts;
    const to = undo ? redoLayouts : undoLayouts;
    if (!from.length)
        return;
    const before = copyLayout();
    const next = JSON.parse(JSON.stringify(from[from.length - 1]));
    // Never reuse an ID, even after undoing creation and branching into new edits.
    next.nextRack = Math.max(next.nextRack, before.nextRack);
    next.nextZone = Math.max(next.nextZone, before.nextZone);
    if (!validLayout(next) || goodsLocations.filter(a => warehouseLayout.racks.some(r => r.id === a.rackId)).some(a => {
        const rack = next.racks.find(r => r.id === a.rackId);
        return !rack || a.level > rackLevels(rack);
    })) {
        layoutMessage('Cannot restore this layout because current storage assignments would be invalid.');
        return;
    }
    try {
        await saveLayout(next);
    } catch (e) {
        layoutMessage(e.message);
        return;
    }
    from.pop();
    to.push(before);
    if (to.length > LAYOUT_HISTORY_LIMIT)
        to.shift();
    if (!objectIn(next, selectedObject))
        selectedObject = null;
    closeWarehouseSize();
    layoutMessage('');
    renderLayout();
    displayGoods();
    updateLayoutHistoryButtons();
    showToast(undo ? 'Layout change undone.' : 'Layout change redone.');
}

// Geometry uses logical grid coordinates. Zoom only changes how it is drawn.
function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function inside(a, b, topMargin = 0) {
    return a.x >= b.x && a.y >= b.y + topMargin && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
}

function copyLayout() {
    return JSON.parse(JSON.stringify(warehouseLayout));
}

function objectIn(layout, selection) {
    if (!selection)
        return null;
    return (layout[selection.kind === 'area' ? 'areas' : selection.kind === 'zone' ? 'zones' : 'racks'] || []).find(item => item.id === selection.id);
}

function classificationError(layout) {
    for (const zone of layout.zones) {
        const type = zone.zoneType || 'General';
        if (!StockroomClassification.STORAGE_TYPES.includes(storageType(zone)))
            return 'Invalid storage type.';
        if (!StockroomClassification.ZONE_TYPES.includes(type))
            return 'Invalid zone type.';
        if (type === 'Designated' && !HANDLING_TYPES.includes(zone.assignedType))
            return `Assign a valid type to ${zone.name}.`;
    }
    for (const rack of layout.racks) {
        const zone = layout.zones.find(z => z.id === rack.zoneId);
        if (!zone)
            continue;
        if (isFloor(rack, layout) && rack.levels !== 1)
            return 'Floor storage must have exactly one level.';
        const prior = warehouseLayout.racks.find(r => r.id === rack.id);
        if (prior && isFloor(prior) !== isFloor(rack, layout))
            return 'Cannot change an existing location between Rack and Floor.';
        const rule = StockroomClassification.rackRule(zone, rack);
        if (rule)
            return rule;
        for (const goods of rackGoods(rack.id)) {
            const reason = rackStorageRestriction(goods, rack, layout);
            if (reason)
                return `${goods.name}: ${reason} Move incompatible goods out first.`;
        }
    }
    return '';
}

function validLayout(layout) {
    const settings = mapSettings(layout);
    if (!validMapSettings(settings))
        return false;
    const bounds = { x: 0, y: 0, w: settings.columns * CELL_SIZE, h: settings.rows * CELL_SIZE };
    for (const zone of layout.zones) {
        if (!inside(zone, bounds) || zone.w < 80 || zone.h < 60)
            return false;
        if (layout.zones.some(other => other.id !== zone.id && overlap(zone, other)))
            return false;
    }
    for (const rack of layout.racks) {
        const zone = layout.zones.find(z => z.id === rack.zoneId);
        if (!zone || !acceptsStorage(zone, isFloor(rack, layout) ? 'Floor' : 'Rack') || (isFloor(rack, layout) && rack.levels !== 1) || !inside(rack, zone, CELL_SIZE) || rack.w < 1 || rack.h < 1)
            return false;
        if (layout.racks.some(other => other.id !== rack.id && overlap(rack, other)))
            return false;
        if (!StockroomPlanner.footprintAllowed(rack, warehouseLayout.racks.find(r => r.id === rack.id), settings.cellMetres))
            return false;
    }
    try {
        StockroomPlanner.validateAreas(layout.areas || [], layout.racks, bounds, warehouseLayout.areas || [], { w: MAP_WIDTH, h: MAP_HEIGHT });
    } catch (e) {
        return false;
    }
    return true;
}

function layoutMessage(message) {
    get('layoutError').textContent = message;
    get('layoutError').hidden = !message;
}

async function commitLayout(next, message) {
    if (warehouseWritePending || !layoutEditing || !isAdmin())
        return false;
    closeResizePanel();
    if (!validLayout(next)) {
        layoutMessage('Invalid layout: check storage collisions, compatible paths, and entrance/exit boundaries.');
        return false;
    }
    for (const key of plannerLocks) {
        const [kind, id] = key.split(':');
        const before = objectIn(warehouseLayout, { kind, id }), after = objectIn(next, { kind, id });
        if (before && (!after || ['x', 'y', 'w', 'h'].some(k => before[k] !== after[k]))) {
            layoutMessage('Unlock the position before moving, resizing or deleting it.');
            return false;
        }
    }
    const typeError = classificationError(next);
    if (typeError) {
        layoutMessage(typeError);
        return false;
    }
    const before = copyLayout();
    const changed = JSON.stringify(before) !== JSON.stringify(next);
    if (!changed)
        return true;
    try {
        await saveLayout(next);
    } catch (e) {
        layoutMessage(e.message);
        return false;
    }
    if (layoutEditing && changed) {
        undoLayouts.push(before);
        if (undoLayouts.length > LAYOUT_HISTORY_LIMIT)
            undoLayouts.shift();
        redoLayouts.length = 0;
    }
    updateLayoutHistoryButtons();
    layoutMessage('');
    renderLayout();
    displayGoods();
    if (message)
        showToast(message);
    return true;
}

// Map rendering and object selection
function positionObject(element, item, width = MAP_WIDTH, height = MAP_HEIGHT) {
    element.style.left = item.x / width * 100 + '%';
    element.style.top = item.y / height * 100 + '%';
    element.style.width = item.w / width * 100 + '%';
    element.style.height = item.h / height * 100 + '%';
    if (element.dataset.kind === 'area')
        positionDoorMarker(element, item, width, height);
}
// Eight handles around the selected rectangle; the opposite edge stays fixed.
function addResizeHandles(element, isMap = false) {
    for (const direction of ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se']) {
        const handle = document.createElement('span');
        handle.className = 'resize-handle resize-' + direction + (isMap ? ' warehouse-resize' : '');
        handle.dataset.resize = direction;
        handle.setAttribute('aria-hidden', 'true');
        handle.title = isMap ? 'Drag to resize warehouse' : 'Drag to resize object';
        element.appendChild(handle);
    }
}

function renderLayout() {
    closeResizePanel();
    if (selectedObject && !objectIn(warehouseLayout, selectedObject))
        selectedObject = null;
    get('editLayout').disabled = warehouseWritePending || (!layoutEditing && (!storageReady || !selectedWarehouseId));
    get('warehouseWarning').hidden = storageReady;
    get('warehouseWarning').textContent = storageReady ? '' : 'Stockroom database unavailable. Check .env and import the warehouse schema; editing is disabled until connected.';
    zoomMap(0);
    const map = get('warehouseMap');
    map.innerHTML = '';
    map.classList.remove('invalid-map');
    map.style.transform = '';
    map.classList.toggle('selected-map', layoutEditing && !selectedObject);
    for (const kind of ['zone', 'rack']) {
        const items = kind === 'zone' ? warehouseLayout.zones : warehouseLayout.racks;
        for (const item of items) {
            const element = document.createElement(kind === 'zone' ? 'div' : 'button');
            element.className = 'layout-object layout-' + kind;
            element.dataset.kind = kind;
            element.dataset.id = item.id;
            if (kind === 'zone') {
                const zoneType = item.zoneType || 'General';
                element.textContent = item.name + ' · ' + storageType(item) + (zoneType === 'Designated' ? ` · ${item.assignedType}` : ` · ${zoneType}`);
                element.dataset.zoneType = zoneType;
                element.dataset.storageType = storageType(item);
                element.style.setProperty('--zone-type-color', zoneType === 'Designated' ? (RACK_HANDLING_COLORS[item.assignedType] || '#64748b') : zoneType === 'Mixed' ? '#64748b' : RACK_HANDLING_COLORS.Normal);
                if (zoneType === 'Designated')
                    element.classList.add('zone-designated');
            } else {
                const idLabel = document.createElement('span');
                idLabel.className = 'rack-id-label';
                idLabel.textContent = item.id;
                element.classList.toggle('floor-location', isFloor(item));
                element.dataset.storageType = isFloor(item) ? 'Floor' : 'Rack';
                const typeLabel = document.createElement('span');
                typeLabel.className = 'rack-type-label';
                typeLabel.textContent = 'Empty';
                element.append(idLabel, typeLabel);
            }
            if (kind === 'zone')
                element.tabIndex = layoutEditing ? 0 : -1;
            else
                element.type = 'button';
            if (selectedObject && selectedObject.kind === kind && selectedObject.id === item.id && layoutEditing)
                element.classList.add('selected-object');
            positionObject(element, item);
            element.onclick = function(event) {
                if (layoutEditing) {
                    if (event.detail === 0)
                        selectObject(kind, item.id);
                } else if (kind === 'rack') {
                    closeRackAssignment();
                    if (activeRack !== item.id)
                        rackLevelFilter = 'all';
                    activeRack = item.id;
                    refreshRack();
                }
            };
            if (kind === 'zone')
                element.onkeydown = function(event) {
                    if (layoutEditing && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault();
                        selectObject(kind, item.id);
                    }
                };
            if (layoutEditing && kind === 'zone')
                addResizeHandles(element);
            map.appendChild(element);
        }
    }
    renderFunctionalAreas(map);
    // Warehouse dimensions are changed only through Warehouse > Resize.
    const floors = warehouseLayout.racks.filter(r => isFloor(r)).length;
    get('layoutCount').textContent = warehouseLayout.zones.length + ' zones · ' + (warehouseLayout.racks.length - floors) + ' racks · ' + floors + ' floor spaces · ' + areaList(warehouseLayout).length + ' functional areas';
    renderWarehouseScale();
    updateProperties();
    refreshRack();
    paintEditorSelection();
}

function selectObject(kind, id) {
    if (resizeDraft && (resizeDraft.selection.kind !== kind || resizeDraft.selection.id !== id))
        closeResizePanel();
    plannerSelection.clear();
    selectedObject = kind ? { kind, id } : null;
    get('warehouseMap').classList.toggle('selected-map', layoutEditing && !selectedObject);
    for (const element of get('warehouseMap').children) {
        element.classList.toggle('selected-object', Boolean(kind) && element.dataset.kind === kind && element.dataset.id === id);
    }
    updateProperties();
    paintEditorSelection();
}

function updateProperties() {
    const item = objectIn(warehouseLayout, selectedObject);
    const visible = layoutEditing && Boolean(item);
    get('deleteObject').disabled = !visible;
    if (!visible) {
        updateRibbon();
        return;
    }
    const isZone = selectedObject.kind === 'zone';
    const isArea = selectedObject.kind === 'area';
    get('areaNameField').hidden = !isArea;
    get('areaTypeField').hidden = !isArea;
    get('objectTitle').textContent = isArea || isZone ? item.name + ' properties' : storageLabel(item) + ' ' + item.id + ' properties';
    get('zoneNameField').hidden = !isZone;
    get('zoneClassificationFields').hidden = !isZone;
    get('rackClassificationFields').hidden = isZone || isArea;
    get('rackCapacityFields').hidden = isZone || isArea;
    if (isArea) {
        updateAreaProperties(item);
    } else if (isZone) {
        get('zoneStorageType').value = storageType(item);
        get('zoneStorageType').disabled = false;
        get('zoneType').value = item.zoneType || 'General';
        get('zoneHandling').value = item.assignedType || 'Normal';
        updateZoneTypeFields();
    } else {
        get('rackHandling').value = item.assignedType || '';
        const zone = warehouseLayout.zones.find(z => z.id === item.zoneId);
        const designated = zone?.zoneType === 'Designated';
        for (const option of get('rackHandling').options)
            option.disabled = (zone?.zoneType || 'General') === 'General' && !!option.value && !StockroomClassification.GENERAL.includes(option.value);
        get('rackHandling').disabled = designated;
        get('rackClassificationHelp').textContent = designated ? `This rack is restricted by ${zone.name} (${zone.assignedType}).` : zone?.zoneType === 'Mixed' ? 'Each rack may be assigned any classification. Unassigned racks accept Normal, Fragile and High value only. Other types need an explicitly assigned rack.' : 'General racks accept Normal, Fragile and High value only. Other types require a Mixed or Designated Zone.';
    }
    for (const id of ['rackLevels', 'rackLength', 'rackWidth', 'rackHeight'])
        get(id).disabled = isZone || isArea;
    if (!isZone && !isArea) {
        const floor = isFloor(item);
        get('rackLevels').disabled = floor;
        get('rackLevelsField').hidden = floor;
        get('capacityHeading').textContent = floor ? 'Floor storage capacity' : 'Physical rack volume';
        get('capacityHelp').textContent = floor ? 'Footprint follows length and width. Right-click Resize for quick changes. Height is the maximum stack height.' : 'Length and width control map footprint. Drag to move; use Properties or right-click Resize to resize. Height is usable height per level. Estimated volume only.';
        get('capacityHeightLabel').textContent = floor ? 'Max stack height (cm)' : 'Height (cm)';
        get('rackLevels').value = floor ? 1 : rackLevels(item);
        get('rackLength').value = item.lengthCm ?? '';
        get('rackWidth').value = item.widthCm ?? '';
        get('rackHeight').value = item.heightCm ?? '';
        updateRackCapacityPreview();
    }
    get('zoneName').value = isZone ? item.name : '';
    get('objectWidth').min = isArea ? 1 : isZone ? 4 : 0.05;
    get('objectHeight').min = isArea ? 1 : isZone ? 3 : 0.05;
    get('objectWidth').max = mapSettings(warehouseLayout).columns;
    get('objectHeight').max = mapSettings(warehouseLayout).rows;
    const storage = !isArea && !isZone;
    if (storage) {
        const scale = mapSettings(warehouseLayout).cellMetres;
        get('rackLength').placeholder = String(StockroomPlanner.cmFromUnits(item.w, scale));
        get('rackWidth').placeholder = String(StockroomPlanner.cmFromUnits(item.h, scale));
    }
    const door = isArea && StockroomPlanner.isDoor(item);
    const edge = door && StockroomPlanner.boundaryEdge(item, { w: MAP_WIDTH, h: MAP_HEIGHT });
    get('objectWidth').readOnly = storage || door && ['left', 'right'].includes(edge);
    get('objectHeight').readOnly = storage || door && ['top', 'bottom'].includes(edge);
    get('objectWidth').value = item.w / CELL_SIZE;
    get('objectHeight').value = item.h / CELL_SIZE;
    updateObjectFootprint();
    if (storage && !StockroomPlanner.footprintMatches(item, mapSettings(warehouseLayout).cellMetres))
        get('objectFootprint').textContent += ' Legacy footprint differs from physical dimensions. Review Properties before applying.';
    updateRibbon();
}

function updateZoneTypeFields() {
    const designated = get('zoneType').value === 'Designated';
    get('zoneHandlingField').hidden = !designated;
    get('zoneHandling').disabled = !designated;
}

// Planning mode and layout settings
function toggleLayoutEdit() {
    if (!requireAdmin())
        return;
    if (warehouseWritePending || (!layoutEditing && (!layoutReady || !storageReady)))
        return;
    if (drag)
        cancelDrag();
    layoutEditing = !layoutEditing;
    resetEditorTools();
    closeWarehouseManagement(false);
    get('createWarehouseForm').hidden = true;
    clearLayoutHistory();
    selectedObject = null;
    setWarehouseTool(get('editLayout'), layoutEditing ? 'check' : 'rename', layoutEditing ? 'Done' : 'Edit');
    get('layoutMode').textContent = layoutEditing ? 'Planning mode' : 'Storage mode';
    get('layoutTools').hidden = !layoutEditing;
    setRibbonTab(layoutEditing ? (isSystemAdmin() ? 'warehouse' : 'layout') : 'find');
    closeWarehouseSize();
    get('warehouseMap').classList.toggle('editing', layoutEditing);
    get('layoutHelp').textContent = layoutEditing ? 'Ctrl/Shift-click to select multiple · Right-click for tools · Auto-saved' : 'Click a storage position to inspect contents';
    get('layoutIntro').textContent = layoutEditing ? 'Arrange storage positions and connect compatible paths.' : 'Select a storage position to check its goods.';
    layoutMessage('');
    renderLayout();
    // Return to the assignment after configuring the selected rack.
    if (!layoutEditing && pendingRackAssignment) {
        const draft = pendingRackAssignment;
        pendingRackAssignment = null;
        if (activeRack === draft.rack && !get('planning').hidden) {
            openRackAssignment();
            get('rackGoodsSearch').value = draft.query;
            get('rackLocationFilter').value = draft.filter;
            refreshRackChoices();
            if (Array.from(get('rackGoodsSelect').options).some(o => o.value === draft.goods)) {
                get('rackGoodsSelect').value = draft.goods;
                updateRackChoice();
                if (Array.from(get('rackSource').options).some(o => o.value === draft.source)) {
                    get('rackSource').value = draft.source;
                    updateSource();
                }
                if (Array.from(get('rackLevel').options).some(o => o.value === draft.level))
                    get('rackLevel').value = draft.level;
                get('rackQuantity').value = draft.quantity;
                updateAssignmentCapacity();
            }
            get('rackAssignForm').scrollIntoView({ block: 'nearest' });
        }
    }
    if (!layoutEditing && databaseSyncTimer !== null)
        scheduleDatabaseCheck();
}
// Map scale converts logical units to physical dimensions.
function metresText(number) {
    return Number(number.toFixed(6)).toLocaleString('en', { maximumFractionDigits: 6 });
}

function renderWarehouseScale() {
    const settings = mapSettings(warehouseLayout);
    get('warehouseScale').textContent = metresText(settings.columns * settings.cellMetres) + ' × ' + metresText(settings.rows * settings.cellMetres) + ' m · ' + settings.columns + ' × ' + settings.rows + ' cells · ' + metresText(settings.cellMetres) + ' m/cell' + (warehouseLayout.mapSettings ? '' : ' (default scale)');
}

function updateObjectFootprint() {
    const scale = mapSettings(warehouseLayout).cellMetres;
    const width = Number(get('objectWidth').value) * scale;
    const height = Number(get('objectHeight').value) * scale;
    get('objectFootprint').textContent = width > 0 && height > 0 ? 'Map footprint (approx.): ' + metresText(width) + ' × ' + metresText(height) + ' m.' : 'Enter valid grid dimensions.';
}

function closeWarehouseSize() {
    get('warehouseSizeForm').hidden = true;
    get('warehouseSizeButton').setAttribute('aria-expanded', 'false');
}

function openWarehouseSize() {
    if (!isSystemAdmin() || !layoutEditing || !storageReady || !layoutReady)
        return;
    get('createWarehouseForm').hidden = true;
    if (!get('warehouseSizeForm').hidden) {
        closeWarehouseSize();
        return;
    }
    const settings = mapSettings(warehouseLayout);
    get('warehouseWidth').value = Number((settings.columns * settings.cellMetres).toFixed(6));
    get('warehouseLength').value = Number((settings.rows * settings.cellMetres).toFixed(6));
    get('warehouseCell').value = settings.cellMetres;
    get('warehouseCell').readOnly = Boolean(warehouseLayout.zones.length || warehouseLayout.racks.length || areaList(warehouseLayout).length);
    get('warehouseSizeError').hidden = true;
    get('warehouseSizeForm').hidden = false;
    get('warehouseSizeButton').setAttribute('aria-expanded', 'true');
    updateWarehouseSizePreview();
}

function readWarehouseSize() {
    const width = Number(get('warehouseWidth').value);
    const length = Number(get('warehouseLength').value);
    const cellMetres = Number(get('warehouseCell').value);
    const columns = Math.round(width / cellMetres);
    const rows = Math.round(length / cellMetres);
    const settings = { columns, rows, cellMetres };
    if (!validMapSettings(settings) || Math.abs(width - columns * cellMetres) > 1e-7 || Math.abs(length - rows * cellMetres) > 1e-7)
        return null;
    return settings;
}

function updateWarehouseSizePreview() {
    const settings = readWarehouseSize();
    get('warehouseSizeError').hidden = true;
    get('warehouseSizePreview').textContent = settings ? settings.columns + ' × ' + settings.rows + ' grid cells · ' + metresText(settings.columns * settings.rows * settings.cellMetres ** 2) + ' m² floor area' : 'Use 4–120 columns and 3–120 rows. Grid cell: 0.1–5 m. Both sides must divide exactly by the cell size.';
}

async function applyWarehouseSize(event) {
    event.preventDefault();
    if (!isSystemAdmin() || !layoutEditing || !storageReady || !layoutReady)
        return;
    if (drag)
        cancelDrag();
    const error = get('warehouseSizeError');
    const settings = readWarehouseSize();
    function reject(message) {
        error.textContent = message;
        error.hidden = false;
    }
    if (!settings) {
        reject('Invalid dimensions. Check the grid cell size and number of cells.');
        return;
    }
    const next = copyLayout();
    if (settings.cellMetres !== mapSettings(next).cellMetres && (next.zones.length || next.racks.length || areaList(next).length)) {
        reject('Grid scale is fixed while layout objects exist.');
        return;
    }
    next.mapSettings = settings;
    const outside = [...next.zones, ...next.racks, ...areaList(next)].filter(item => item.x + item.w > settings.columns * CELL_SIZE || item.y + item.h > settings.rows * CELL_SIZE || item.x < 0 || item.y < 0);
    if (outside.length) {
        reject('Cannot shrink the warehouse: ' + outside.map(item => item.name || item.id).join(', ') + ' would be outside the new boundary. Move or resize them first.');
        return;
    }
    if (await commitLayout(next, 'Warehouse size saved.'))
        closeWarehouseSize();
    else
        reject(get('layoutError').textContent || 'Warehouse size could not be saved.');
}

function configureActiveRack() {
    if (!requireAdmin())
        return;
    if (!activeRack || layoutEditing || !layoutReady || !storageReady)
        return;
    if (!get('rackAssignForm').hidden)
        pendingRackAssignment = {
            rack: activeRack,
            query: get('rackGoodsSearch').value,
            filter: get('rackLocationFilter').value,
            goods: get('rackGoodsSelect').value,
            source: get('rackSource').value,
            level: get('rackLevel').value,
            quantity: get('rackQuantity').value
        };
    toggleLayoutEdit();
    selectObject('rack', activeRack);
    setRibbonTab('properties');
    get('layoutProperties').scrollIntoView({ block: 'start' });
    get('rackLength').focus({ preventScroll: true });
}

// Create, remove and resize layout objects
async function addLayoutObject(kind) {
    if (warehouseWritePending || !layoutEditing)
        return;
    const next = copyLayout();
    const isZone = kind === 'zone';
    const requestedStorage = kind === 'floor' ? 'Floor' : 'Rack';
    const id = isZone ? 'Z' + next.nextZone : 'R' + String(next.nextRack).padStart(2, '0');
    let areas = isZone ? [{ x: 0, y: 0, w: MAP_WIDTH, h: MAP_HEIGHT }] : next.zones;
    if (!isZone && selectedObject && selectedObject.kind !== 'area') {
        const selected = objectIn(next, selectedObject);
        const preferred = selectedObject.kind === 'zone' ? selected.id : selected.zoneId;
        areas = areas.filter(z => z.id === preferred);
    }
    if (!isZone)
        areas = areas.filter(z => acceptsStorage(z, requestedStorage));
    const w = isZone ? Math.min(160, MAP_WIDTH) : 40, h = isZone ? Math.min(80, MAP_HEIGHT) : 40;
    for (const area of areas) {
        const top = area.y + (isZone ? 0 : CELL_SIZE);
        for (let y = Math.ceil(top / CELL_SIZE) * CELL_SIZE; y + h <= area.y + area.h; y += CELL_SIZE) {
            for (let x = Math.ceil(area.x / CELL_SIZE) * CELL_SIZE; x + w <= area.x + area.w; x += CELL_SIZE) {
                const item = {
                    id,
                    x,
                    y,
                    w,
                    h
                };
                if (isZone) {
                    item.name = 'Zone ' + next.nextZone;
                    item.zoneType = 'General';
                    item.assignedType = null;
                    item.storageType = 'Rack';
                }
                else {
                    item.zoneId = area.id;
                    item.locationType = requestedStorage;
                    item.levels = requestedStorage === 'Floor' ? 1 : 3;
                    item.assignedType = area.zoneType === 'Designated' ? area.assignedType : null;
                }
                const list = isZone ? next.zones : next.racks;
                list.push(item);
                if (validLayout(next)) {
                    if (isZone)
                        next.nextZone++;
                    else
                        next.nextRack++;
                    if (await commitLayout(next, isZone ? 'Zone created.' : requestedStorage + ' location created.')) {
                        selectObject(isZone ? 'zone' : 'rack', id);
                        setRibbonTab(isZone ? 'classification' : 'properties');
                    }
                    return;
                }
                list.pop();
            }
        }
    }
    layoutMessage(isZone ? 'No free space for a new zone. Move or resize an existing zone.' : 'No free space in a ' + requestedStorage + ' zone. Select a matching zone or resize it.');
}

async function deleteLayoutObject() {
    if (warehouseWritePending || !layoutEditing)
        return;
    const item = objectIn(warehouseLayout, selectedObject);
    if (!item || plannerSelection.size > 1 || lockedGeometry(selectedObject))
        return;
    const isZone = selectedObject.kind === 'zone';
    if (isZone && warehouseLayout.racks.some(r => r.zoneId === item.id)) {
        layoutMessage('Move or delete all storage positions in this zone first.');
        return;
    }
    if (!isZone && goodsLocations.some(a => a.rackId === item.id)) {
        layoutMessage('This storage position contains goods. Unassign or move them before deleting it.');
        return;
    }
    if (!confirm('Delete ' + (item.name || item.id) + '?'))
        return;
    const next = copyLayout();
    const key = selectedObject.kind === 'area' ? 'areas' : isZone ? 'zones' : 'racks';
    next[key] = next[key].filter(o => o.id !== item.id);
    if (await commitLayout(next, 'Object deleted.')) {
        selectedObject = null;
        renderLayout();
    }
}

async function resizeLayoutObject(event) {
    event.preventDefault();
    const next = copyLayout();
    const item = objectIn(next, selectedObject);
    if (!item || plannerSelection.size > 1)
        return;
    const snap = get('snapGrid').checked;
    const dimension = value => snap ? Math.round(value) * CELL_SIZE : Math.round(value * CELL_SIZE);
    const prior = objectIn(warehouseLayout, selectedObject);
    if (ribbonTab === 'properties' && selectedObject.kind !== 'rack') {
        if (!get('objectWidth').readOnly && Number(get('objectWidth').value) !== prior.w / CELL_SIZE)
            item.w = dimension(Number(get('objectWidth').value));
        if (!get('objectHeight').readOnly && Number(get('objectHeight').value) !== prior.h / CELL_SIZE)
            item.h = dimension(Number(get('objectHeight').value));
    }
    if (selectedObject.kind === 'area') {
        item.name = get('areaName').value.trim();
        item.type = get('areaType').value;
        if (!item.name) {
            layoutMessage('Enter an area name.');
            return;
        }
        const old = objectIn(warehouseLayout, selectedObject);
        if (!['type', 'w', 'h'].every(k => item[k] === old[k]))
            StockroomPlanner.snapDoor(item, { w: MAP_WIDTH, h: MAP_HEIGHT });
    } else if (selectedObject.kind === 'zone') {
        const name = get('zoneName').value.trim();
        if (!name) {
            layoutMessage('Enter a zone name.');
            return;
        }
        if (next.zones.some(z => z.id !== item.id && z.name.toLowerCase() === name.toLowerCase())) {
            layoutMessage('Zone name already exists.');
            return;
        }
        item.name = name;
        const newStorage = get('zoneStorageType').value;
        if (newStorage !== 'Flexible' && next.racks.some(r => r.zoneId === item.id && (isFloor(r, next) ? 'Floor' : 'Rack') !== newStorage)) {
            layoutMessage('Existing storage positions are incompatible with this zone type.');
            return;
        }
        item.storageType = newStorage;
        item.zoneType = get('zoneType').value;
        item.assignedType = item.zoneType === 'Designated' ? get('zoneHandling').value : null;
        // This proposal also reclassifies the zone's racks; occupied incompatible
        // racks are blocked by classificationError() and server validation.
        if (item.zoneType === 'Designated') {
            for (const rack of next.racks.filter(r => r.zoneId === item.id))
                rack.assignedType = item.assignedType;
        }
    } else {
        item.assignedType = get('rackHandling').value || null;
        const zone = next.zones.find(z => z.id === item.zoneId);
        if (zone?.zoneType === 'Designated')
            item.assignedType = zone.assignedType;
        if (ribbonTab !== 'properties') {
            await commitLayout(next, 'Classification saved.');
            return;
        }
        const levels = isFloor(item, next) ? 1 : Number(get('rackLevels').value);
        if (!Number.isInteger(levels) || levels < 1 || levels > 20) {
            layoutMessage('Enter 1–20 levels.');
            return;
        }
        if (goodsLocations.some(a => a.rackId === item.id && a.level > levels)) {
            layoutMessage('Move goods from levels that would be removed first.');
            return;
        }
        item.levels = levels;
        const fields = ['rackLength', 'rackWidth', 'rackHeight'].map(id => get(id).value);
        if (fields.every(v => v === '') && !hasDimensions(item)) { /* Legacy or new unconfigured rack. */ }
        else {
            [item.lengthCm, item.widthCm, item.heightCm] = fields.map(Number);
            if (!hasDimensions(item)) {
                layoutMessage('Enter all three valid physical dimensions.');
                return;
            }
            const scale = mapSettings(next).cellMetres;
            if (!StockroomPlanner.footprintMatches(prior, scale) && !window.confirm('The existing drawing differs from its physical dimensions. Apply the entered physical dimensions to the map?'))
                return;
            StockroomPlanner.syncFootprint(item, scale);
            for (const goods of rackGoods(item.id).filter(g => hasDimensions(g))) {
                const error = capacityError(goods, item, Number(goods.level), goodsList, true, goods.id);
                if (error) {
                    layoutMessage(goods.name + ': ' + error);
                    return;
                }
            }
        }
    }
    if (lockedGeometry(selectedObject) && ['x', 'y', 'w', 'h'].some(k => item[k] !== objectIn(warehouseLayout, selectedObject)[k])) {
        layoutMessage('Unlock the position before changing its geometry.');
        return;
    }
    await commitLayout(next, 'Properties saved.');
}
// Use the initial zoom and scroll position so a changing map size does not
// change the drag coordinate system. All geometry stays in logical map units.
// Drag and drop editing
function dragDelta(event, state) {
    const scroll = get('warehouseMap').parentElement;
    return {
        x: (event.clientX - state.startX + scroll.scrollLeft - state.scrollX) / state.zoom,
        y: (event.clientY - state.startY + scroll.scrollTop - state.scrollY) / state.zoom
    };
}

function beginDrag(event) {
    if (warehouseWritePending || !layoutEditing || drag || event.button !== 0)
        return;
    const handle = event.target.closest('.resize-handle');
    const element = event.target.closest('.layout-object');
    if (handle && handle.classList.contains('warehouse-resize'))
        return;
    if (handle && element) {
        const o = objectIn(warehouseLayout, { kind: element.dataset.kind, id: element.dataset.id });
        if (element.dataset.kind === 'rack' || element.dataset.kind === 'area' && StockroomPlanner.isDoor(o))
            return;
    }
    if (!element) {
        if (event.target === get('warehouseMap'))
            selectObject(null, null);
        return;
    }
    event.preventDefault();
    if (element && (event.ctrlKey || event.metaKey || event.shiftKey)) {
        selectMultiple(element.dataset.kind, element.dataset.id);
        return;
    }
    if (element)
        selectObject(element.dataset.kind, element.dataset.id);
    if (element && lockedGeometry(selectedObject)) {
        layoutMessage('Position locked. Unlock it in Layout to move or resize.');
        return;
    }
    const map = get('warehouseMap'), scroll = map.parentElement;
    drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        scrollX: scroll.scrollLeft,
        scrollY: scroll.scrollTop,
        zoom: mapZoom,
        selection: { ...selectedObject },
        mode: handle ? 'resize' : 'move',
        direction: handle ? handle.dataset.resize : '',
        next: null,
        valid: true
    };
    map.setPointerCapture(event.pointerId);
    layoutMessage('');
}

function moveDrag(event) {
    if (!drag || drag.pointerId !== event.pointerId)
        return;
    const delta = dragDelta(event, drag);
    const next = copyLayout();
    const snap = get('snapGrid').checked ? CELL_SIZE : 1;
    const round = value => Math.round(value / snap) * snap;
    const east = drag.direction.includes('e'), west = drag.direction.includes('w');
    const south = drag.direction.includes('s'), north = drag.direction.includes('n');
    let width = MAP_WIDTH, height = MAP_HEIGHT;
    {
        const item = objectIn(next, drag.selection);
        const before = objectIn(warehouseLayout, drag.selection);
        const isZone = drag.selection.kind === 'zone';
        const isArea = drag.selection.kind === 'area';
        if (drag.mode === 'resize') {
            if (!isArea && !isZone)
                return;
            if (east || west)
                item.w = Math.max(isArea ? 20 : isZone ? 80 : 1, round(before.w + (west ? -delta.x : delta.x)));
            if (south || north)
                item.h = Math.max(isArea ? 20 : isZone ? 60 : 1, round(before.h + (north ? -delta.y : delta.y)));
            if (west)
                item.x = before.x + before.w - item.w;
            if (north)
                item.y = before.y + before.h - item.h;
            get('objectWidth').value = item.w / CELL_SIZE;
            get('objectHeight').value = item.h / CELL_SIZE;
            updateObjectFootprint();
        } else {
            item.x = round(before.x + delta.x);
            item.y = round(before.y + delta.y);
            if (isZone) {
                for (const rack of next.racks.filter(r => r.zoneId === item.id)) {
                    rack.x += item.x - before.x;
                    rack.y += item.y - before.y;
                }
            } else if (!isArea) {
                const zone = next.zones.find(z => inside(item, z, CELL_SIZE));
                if (zone && acceptsStorage(zone, isFloor(before) ? 'Floor' : 'Rack'))
                    item.zoneId = zone.id;
            }
        }
    }
    if (drag.selection?.kind === 'area' && (delta.x !== 0 || delta.y !== 0))
        StockroomPlanner.snapDoor(objectIn(next, drag.selection), { w: width, h: height });
    drag.next = next;
    drag.valid = validLayout(next);
    const map = get('warehouseMap');
    for (const element of map.querySelectorAll('.layout-object')) {
        const candidate = objectIn(next, { kind: element.dataset.kind, id: element.dataset.id });
        positionObject(element, candidate, width, height);
        element.classList.toggle('invalid-object', !drag.valid && element.classList.contains('selected-object'));
    }
}

async function finishDrag(event) {
    if (!drag || drag.pointerId !== event.pointerId)
        return;
    const pending = drag;
    drag = null;
    const map = get('warehouseMap');
    if (map.hasPointerCapture(event.pointerId))
        map.releasePointerCapture(event.pointerId);
    if (pending.next && pending.valid) {
        if (!(await commitLayout(pending.next, '')))
            renderLayout();
    } else {
        renderLayout();
        if (pending.next)
            layoutMessage(pending.mode === 'resize' ? 'Invalid size. Objects cannot overlap or leave their boundaries. Previous size restored.' : 'Invalid position. The object returned to its previous location.');
    }
}

function cancelDrag() {
    if (!drag)
        return;
    const pointer = drag.pointerId;
    drag = null;
    const map = get('warehouseMap');
    if (map.hasPointerCapture(pointer))
        map.releasePointerCapture(pointer);
    renderLayout();
}

function drawMapSize(width, height) {
    const map = get('warehouseMap');
    map.style.width = width * mapZoom + 'px';
    map.style.height = height * mapZoom + 'px';
    map.style.backgroundSize = CELL_SIZE * mapZoom + 'px ' + CELL_SIZE * mapZoom + 'px';
    if (!drag)
        for (const el of map.querySelectorAll('.layout-area[data-edge]')) {
            const area = areaList(warehouseLayout).find(a => a.id === el.dataset.id);
            if (area)
                positionDoorMarker(el, area, width, height);
        }
}

function zoomMap(change) {
    if (drag && change)
        return;
    if (change)
        closeResizePanel();
    mapZoom = Math.max(0.15, Math.min(1.6, change ? Math.round((mapZoom + change) * 100) / 100 : mapZoom));
    drawMapSize(MAP_WIDTH, MAP_HEIGHT);
    get('zoomLabel').textContent = Math.round(mapZoom * 100) + '%';
}

// Storage capacity and allocation limits
function updateRackCapacityPreview() {
    const item = {
        lengthCm: Number(get('rackLength').value),
        widthCm: Number(get('rackWidth').value),
        heightCm: Number(get('rackHeight').value)
    };
    const selected = objectIn(warehouseLayout, selectedObject);
    get('rackCapacityPreview').textContent = hasDimensions(item) ? isFloor(selected) ? cubicMetres(volume(item)) + ' estimated floor storage volume' : cubicMetres(volume(item)) + ' per level · ' + cubicMetres(volume(item) * Number(get('rackLevels').value)) + ' total' : 'Capacity not configured.';
}

function renderCapacitySummary() {
    const panel = get('rackCapacitySummary');
    panel.replaceChildren();
    const rack = warehouseLayout.racks.find(r => r.id === activeRack);
    panel.hidden = !rack || layoutEditing;
    if (panel.hidden)
        return;
    const heading = document.createElement('b');
    heading.textContent = isFloor(rack) ? 'Floor storage · single position' : 'Storage volume · ' + rackLevels(rack) + ' levels';
    panel.append(heading);
    if (!hasDimensions(rack)) {
        const msg = document.createElement('p');
        msg.className = 'muted';
        msg.textContent = 'Physical dimensions not configured. Set them before assigning goods.';
        panel.append(msg);
        if (!isAdmin()) {
            msg.textContent = 'Physical dimensions not configured. Ask a Manager or Admin before storing goods.';
            return;
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Configure location';
        button.className = 'configure-rack';
        button.disabled = !storageReady || !layoutReady;
        button.onclick = configureActiveRack;
        panel.append(button);
        return;
    }
    const cap = volume(rack);
    const total = document.createElement('small');
    total.className = 'muted';
    total.textContent = cubicMetres(cap * rackLevels(rack)) + (isFloor(rack) ? ' estimated volume' : ' total volume · Select a level to filter goods');
    panel.append(total);
    const grid = document.createElement('div');
    grid.className = 'capacity-grid';
    panel.append(grid);
    for (let level = 1; level <= rackLevels(rack); level++) {
        const usage = levelUsage(rack, level, goodsList);
        const percentage = usage.used / cap * 100;
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'capacity-row';
        row.setAttribute('aria-pressed', String(rackLevelFilter === String(level)));
        row.onclick = function() {
            filterRackLevel(rackLevelFilter === String(level) ? 'all' : String(level));
            // Restore keyboard focus after rebuilding the level cards.
            const next = panel.querySelector('[data-volume-level="' + level + '"]');
            if (next)
                next.focus({ preventScroll: true });
        };
        row.dataset.volumeLevel = String(level);
        const label = document.createElement('span');
        label.className = 'capacity-level';
        label.textContent = levelLabel(rack, level);
        const percent = document.createElement('strong');
        percent.className = 'capacity-percent';
        percent.textContent = usage.unknown ? 'Unknown' : percentage > 0 && percentage < 0.1 ? '<0.1%' : percentage < 100 && percentage >= 99.95 ? '>99.9%' : percentage.toLocaleString('en', { maximumFractionDigits: 1 }) + '%';
        const bar = document.createElement('span');
        bar.className = 'capacity-track';
        bar.setAttribute('aria-hidden', 'true');
        const fill = document.createElement('span');
        fill.className = 'capacity-fill';
        fill.style.width = Math.min(100, percentage) + '%';
        if (usage.unknown)
            bar.classList.add('unknown-volume');
        else if (percentage >= 100)
            fill.classList.add('volume-full');
        else if (percentage >= 85)
            fill.classList.add('volume-near-full');
        bar.append(fill);
        const detail = document.createElement('small');
        detail.className = 'capacity-detail';
        detail.textContent = cubicMetres(usage.used) + ' / ' + cubicMetres(cap) + (usage.unknown ? ' (known only)' : '');
        const note = document.createElement('small');
        note.className = 'muted';
        note.textContent = usage.unknown ? usage.unknown + ' goods without dimensions · remaining unknown' : usage.used >= cap ? 'Full' : usage.used === 0 ? 'Empty · ' + cubicMetres(cap) + ' available' : cubicMetres(Math.max(0, cap - usage.used)) + ' available';
        row.append(label, percent, bar, detail, note);
        grid.append(row);
    }
    const disclaimer = document.createElement('small');
    disclaimer.className = 'muted';
    disclaimer.textContent = 'Volume estimate only; actual packing and weight limits are not checked.';
    panel.append(disclaimer);
}
// Calculate the largest quantity that can be assigned from the selected source.
function assignmentLimit(goods, rack, level, source) {
    if (!goods || !rack)
        return 0;
    const available = source ? allocationsFor(goods.id).find(a => a.rackId === source.rackId && a.level === source.level)?.qty || 0 : unassignedQuantity(goods);
    if (!available || (source && source.rackId === rack.id && source.level === level))
        return 0;
    if (capacityError({ ...goods, qty: 1 }, rack, level, goodsList))
        return 0;
    const usage = levelUsage(rack, level);
    return Math.max(0, Math.min(available, Math.floor((volume(rack) - usage.used + 1e-6) / volume(goods))));
}

function updateAssignmentCapacity() {
    const goods = goodsList.find(g => g.id === get('rackGoodsSelect').value);
    const rack = warehouseLayout.racks.find(r => r.id === activeRack), level = Number(get('rackLevel').value), qty = Number(get('rackQuantity').value);
    const hint = get('assignmentCapacity'), source = chosenSource();
    const configured = rack && hasDimensions(rack);
    const goodsConfigured = goods && hasDimensions(goods);
    get('assignmentEditGoods').hidden = !isAdmin() || retrievingGoods || !goods || goodsConfigured;
    get('assignmentEditGoods').disabled = !storageReady;
    get('assignmentConfigure').hidden = !isAdmin() || retrievingGoods || !rack || configured;
    get('assignmentConfigure').disabled = !storageReady || !layoutReady;
    const restriction = !retrievingGoods ? rackStorageRestriction(goods, rack) : '';
    const classificationHint = get('assignmentClassification');
    classificationHint.hidden = !restriction;
    classificationHint.textContent = restriction ? 'Incompatible classification: ' + restriction : '';
    get('assignmentFindSuitable').hidden = retrievingGoods || !goods;
    get('assignmentFindSuitable').disabled = !storageReady || !layoutReady;
    const limit = restriction ? 0 : assignmentLimit(goods, rack, level, source);
    get('rackMax').disabled = !limit || !storageReady || !layoutReady;
    get('rackSave').disabled = true;
    get('rackRemove').disabled = !source || source.rackId !== activeRack || !Number.isSafeInteger(qty) || qty < 1 || qty > Number(get('rackQuantity').max) || !storageReady || !layoutReady;
    if (retrievingGoods) {
        get('rackMax').disabled = !source || !goods || !Number(get('rackQuantity').max);
        hint.textContent = 'Retrieved quantity returns to unassigned stock. Total stock does not change.';
        return;
    }
    let remaining = '';
    if (configured && level >= 1 && level <= rackLevels(rack)) {
        const usage = levelUsage(rack, level);
        remaining = usage.unknown ? 'Level ' + level + ': remaining capacity unknown (unmeasured goods). ' : 'Level ' + level + ' available: ' + cubicMetres(Math.max(0, volume(rack) - usage.used)) + '. ';
    }
    if (!configured)
        remaining = 'Location capacity not configured. ';
    if (!goods || !rack) {
        hint.textContent = remaining + 'Select goods to continue.';
        return;
    }
    // Explain each missing measurement independently before checking volume.
    if (!configured || !goodsConfigured) {
        const issues = [];
        if (!configured)
            issues.push(isFloor(rack) ? 'Set the length, width and maximum stacking height for ' + rack.id + '.' : 'Set the inside dimensions per level for ' + rack.id + '.');
        if (!goodsConfigured)
            issues.push('Set the dimensions per ' + (goods.unit || 'piece').toLowerCase() + ' for ' + goods.name + '.');
        hint.textContent = remaining + issues.join(' ') + (!isAdmin() ? ' Ask a Manager or Admin to configure missing dimensions.' : '');
        return;
    }
    if (restriction) {
        hint.textContent = remaining + 'Storage is blocked by the classification policy.';
        return;
    }
    try {
        transferLocations(goods, source, { rackId: activeRack, level }, qty);
        const usage = levelUsage(rack, level);
        hint.textContent = remaining + 'Required: ' + cubicMetres(volume(goods) * qty) + ' · Remaining after assignment: ' + cubicMetres(Math.max(0, volume(rack) - usage.used - volume(goods) * qty)) + '. Max: ' + limit + '.';
        get('rackSave').disabled = !storageReady || !layoutReady;
    } catch (error) {
        hint.textContent = remaining + error.message + (limit ? ' Max: ' + limit + '.' : '');
    }
}

function fillMaximumQuantity() {
    if (retrievingGoods) {
        get('rackQuantity').value = get('rackQuantity').max;
        updateAssignmentCapacity();
        return;
    }
    const goods = goodsList.find(g => g.id === get('rackGoodsSelect').value);
    const rack = warehouseLayout.racks.find(r => r.id === activeRack);
    const limit = assignmentLimit(goods, rack, Number(get('rackLevel').value), chosenSource());
    if (limit)
        get('rackQuantity').value = limit;
    updateAssignmentCapacity();
}

// Switch between warehouses
async function switchWarehouse(id, goodsId = '', keepEditing = false) {
    const selector = get('warehouseSelector');
    const resume = layoutEditing && keepEditing && isAdmin();
    const reset = () => {
        selector.value = String(selectedWarehouseId);
    };
    if (warehouseWritePending || !storageReady || !id || (layoutEditing && !resume)) {
        reset();
        return;
    }
    if (Number(id) === Number(selectedWarehouseId) && !goodsId) {
        reset();
        return;
    }
    // Saving is automatic only after a successful Apply or map operation. Warn
    // before discarding an open form, and never switch during an active drag.
    if (resume) {
        if (drag) {
            reset();
            return;
        }
        if (['layoutProperties', 'warehouseSizeForm', 'createWarehouseForm', 'warehouseManagementPanel'].some(id => !get(id).hidden) &&
            !window.confirm('Switch warehouse? Any unapplied form changes will be discarded. Saved changes will be kept.')) {
            reset();
            return;
        }
        pendingRackAssignment = null;
        selectedObject = null;
        clearLayoutHistory();
        closeWarehouseManagement(false);
    }
    closeRackAssignment();
    closeDrawer();
    // Reload the iframe only; the new warehouse starts with fresh state and history.
    const url = new URL(location.href);
    url.searchParams.set('warehouseId', String(id));
    if (goodsId)
        url.searchParams.set('locate', goodsId);
    else
        url.searchParams.delete('locate');
    if (resume)
        url.searchParams.set('resumeEdit', '1');
    else
        url.searchParams.delete('resumeEdit');
    url.searchParams.set('embed', 'warehouse');
    location.replace(url.toString());
}
let warehouseAction = null;
let warehouseStatusTab = 'Active';

// Warehouse administration
function clearWarehousePassword() {
    get('warehousePassword').value = '';
    get('warehousePassword').disabled = true;
    get('warehousePasswordLabel').hidden = true;
}

function closeWarehouseManagement(restoreFocus = true) {
    if (warehouseWritePending)
        return;
    get('warehouseManagementPanel').hidden = true;
    get('warehouseManagementAction').hidden = true;
    warehouseAction = null;
    clearWarehousePassword();
    if (restoreFocus)
        get('manageWarehouses').focus();
}

function startWarehouseAction(w, action) {
    if (!isSystemAdmin() || !layoutEditing || warehouseWritePending)
        return;
    warehouseAction = {
        id: w.id,
        name: w.name,
        action,
        historyUnknown: action === 'delete' && w.historyUnknown
    };
    get('warehouseManagementError').textContent = '';
    get('warehouseLegacyWarning').hidden = !warehouseAction.historyUnknown;
    get('warehouseLegacyAck').checked = false;
    clearWarehousePassword();
    if (action === 'delete') {
        get('warehousePasswordLabel').hidden = false;
        get('warehousePassword').disabled = false;
    }
    get('warehouseManagementAction').hidden = false;
    get('warehouseActionTitle').textContent = (action === 'delete' ? 'Permanent delete' : action[0].toUpperCase() + action.slice(1)) + ' · ' + w.name;
    get('warehouseActionHint').textContent = action === 'rename' ? 'Enter the new name.' : action === 'restore' ? 'Enter the warehouse name to restore.' : 'Enter the exact warehouse name to confirm. ' + (action === 'delete' ? 'This permanently removes the empty warehouse and cannot be undone. Enter your current Admin password.' : 'The layout and audit history are preserved.');
    get('warehouseActionInput').value = action === 'rename' ? w.name : '';
    get('warehouseActionSubmit').textContent = action === 'delete' ? 'Permanently delete' : 'Confirm ' + action;
    get('warehouseActionSubmit').classList.toggle('wh-danger', action === 'delete');
    updateWarehouseActionConfirm();
    get('warehouseActionInput').focus();
    get('warehouseManagementAction').scrollIntoView({ block: 'nearest' });
}

function updateWarehouseActionConfirm() {
    const a = warehouseAction, v = get('warehouseActionInput').value;
    get('warehouseActionSubmit').disabled = !a || (a.action === 'rename' ? !v.trim() : v !== a.name) || (a.historyUnknown && !get('warehouseLegacyAck').checked) || (a.action === 'delete' && !get('warehousePassword').value);
}

function warehouseDeleteReason(w, protect) {
    if (w.occupied)
        return 'Remove goods first.';
    if (protect)
        return 'Keep at least one active warehouse.';
    if (w.hasStockHistory)
        return 'Recorded stock history exists. Archive instead.';
    if (w.hasLayout)
        return 'Clear all zones, storage positions and functional areas first.';
    if (!w.canDelete)
        return 'Warehouse cannot be deleted.';
    return '';
}

async function loadWarehouseManagement(requestedAction = null) {
    if (!isSystemAdmin() || !layoutEditing || warehouseWritePending)
        return;
    if (drag)
        cancelDrag();
    closeWarehouseSize();
    get('warehouseManagementAction').hidden = true;
    warehouseAction = null;
    clearWarehousePassword();
    const panel = get('warehouseManagementPanel');
    const opening = panel.hidden;
    panel.hidden = false;
    get('createWarehouseForm').hidden = true;
    if (opening) {
        warehouseStatusTab = 'Active';
        get('warehouseAuditSection').open = false;
        get('warehouseManagementClose').focus();
    }
    if (['rename', 'archive', 'delete'].includes(requestedAction))
        warehouseStatusTab = 'Active';
    if (requestedAction === 'restore')
        warehouseStatusTab = 'Archived';
    if (requestedAction === 'history')
        get('warehouseAuditSection').open = true;
    get('warehouseManagementError').textContent = '';
    const list = get('warehouseManagementList');
    list.textContent = 'Loading…';
    try {
        const data = await apiRequest('/api/stockroom/warehouses/manage');
        if (panel.hidden || !layoutEditing)
            return;
        list.replaceChildren();
        const activeCount = data.warehouses.filter(w => w.status === 'Active').length;
        get('whTotalCount').textContent = data.warehouses.length;
        get('whActiveCount').textContent = activeCount;
        get('whArchivedCount').textContent = data.warehouses.filter(w => w.status === 'Archived').length;
        for (const b of panel.querySelectorAll('[data-wh-status]')) {
            const status = b.dataset.whStatus;
            b.setAttribute('aria-pressed', String(status === warehouseStatusTab));
            b.textContent = status + ' (' + data.warehouses.filter(w => w.status === status).length + ')';
        }
        const visible = data.warehouses.filter(w => w.status === warehouseStatusTab);
        if (!visible.length)
            list.textContent = 'No warehouses in this category.';
        for (const w of visible) {
            const row = document.createElement('div');
            row.className = 'wh-admin-entry';
            const head = document.createElement('div');
            head.className = 'wh-card-heading';
            const symbol = document.createElement('span');
            symbol.className = 'wh-card-icon';
            symbol.setAttribute('aria-hidden', 'true');
            symbol.append(warehouseToolIcon(w.status === 'Archived' ? 'archive' : 'warehouse'));
            const details = document.createElement('div');
            details.className = 'wh-card-details';
            const name = document.createElement('b');
            name.textContent = w.name;
            details.append(name);
            const meta = document.createElement('p');
            meta.className = 'muted';
            meta.textContent = `${metresText(w.columns * w.rows * w.cellMetres ** 2)} m² · ${w.zoneCount} zones · ${w.positionCount} positions`;
            details.append(meta);
            const status = document.createElement('span');
            status.className = 'wh-card-status' + (w.status === 'Active' ? ' is-active' : '');
            status.textContent = w.status;
            head.append(symbol, details, status);
            row.append(head);
            const footer = document.createElement('div');
            footer.className = 'wh-card-footer';
            const occupancy = document.createElement('span');
            occupancy.className = 'wh-card-occupancy muted';
            occupancy.textContent = w.occupied ? 'Contains goods' : w.hasStockHistory ? 'Empty · recorded stock history' : w.historyUnknown ? 'Empty · earlier history unavailable' : 'Empty · no recorded stock movement';
            footer.append(occupancy);
            const tools = document.createElement('div');
            tools.className = 'wh-card-tools';
            const protect = w.status === 'Active' && activeCount <= 1;
            const add = (label, action, disabled = false, reason = '') => {
                const b = document.createElement('button');
                b.type = 'button';
                b.append(warehouseToolIcon(({ rename: 'rename', restore: 'restore', archive: 'archive', delete: 'bin' })[action]), document.createTextNode(label));
                b.disabled = disabled;
                b.title = reason;
                if (action === 'delete')
                    b.className = 'wh-delete';
                b.onclick = () => startWarehouseAction(w, action);
                tools.append(b);
            };
            add('Rename', 'rename');
            if (w.status === 'Archived')
                add('Restore', 'restore');
            else
                add('Archive', 'archive', w.occupied || protect, w.occupied ? 'Remove goods first.' : protect ? 'Keep one active warehouse.' : '');
            const deleteReason = warehouseDeleteReason(w, protect);
            add('Delete', 'delete', !!deleteReason, deleteReason || 'Requires Admin password.');
            footer.append(tools);
            row.append(footer);
            list.append(row);
        }
        if (['rename', 'archive', 'delete'].includes(requestedAction)) {
            const w = data.warehouses.find(w => w.id === selectedWarehouseId);
            if (w) {
                const protect = w.status === 'Active' && activeCount <= 1;
                const reason = requestedAction === 'delete' ? warehouseDeleteReason(w, protect) : requestedAction === 'archive' ? (w.occupied ? 'Remove goods first.' : protect ? 'Keep at least one active warehouse.' : '') : '';
                if (reason)
                    get('warehouseManagementError').textContent = reason;
                else
                    startWarehouseAction(w, requestedAction);
            }
        }
        const log = get('warehouseAuditList');
        log.replaceChildren();
        if (!data.audit.length)
            log.textContent = 'No recorded activity yet.';
        for (const a of data.audit) {
            const line = document.createElement('p');
            line.textContent = `${new Date(a.created_at).toLocaleString()} · ${a.actor_name} (${a.actor_id}) · ${a.action} · ${a.warehouse_name}`;
            log.append(line);
        }
    } catch (e) {
        list.textContent = '';
        get('warehouseManagementError').textContent = e.message;
    }
}

// Register warehouse event handlers
function initWarehouse() {
    initPlannerTools();
    initEditorTools();
    initResizePanel();
    get('manageWarehouses').onclick = () => loadWarehouseManagement('restore');
    get('warehouseManagementRefresh').onclick = () => loadWarehouseManagement();
    get('warehouseManagementClose').onclick = () => closeWarehouseManagement();
    get('renameWarehouse').onclick = () => loadWarehouseManagement('rename');
    get('archiveWarehouse').onclick = () => loadWarehouseManagement('archive');
    get('deleteWarehouse').onclick = () => loadWarehouseManagement('delete');
    get('warehouseHistory').onclick = () => loadWarehouseManagement('history');
    for (const b of get('warehouseManagementPanel').querySelectorAll('[data-wh-status]'))
        b.onclick = () => {
            warehouseStatusTab = b.dataset.whStatus;
            loadWarehouseManagement();
        };
    get('warehousePassword').oninput = updateWarehouseActionConfirm;
    get('warehouseActionInput').oninput = updateWarehouseActionConfirm;
    get('warehouseLegacyAck').onchange = updateWarehouseActionConfirm;
    get('warehouseManagementNew').onclick = () => {
        if (!warehouseWritePending) {
            closeWarehouseManagement();
            get('newWarehouse').click();
        }
    };
    get('warehouseManagementPanel').onclick = e => {
        if (e.target === get('warehouseManagementPanel'))
            closeWarehouseManagement();
    };
    get('warehouseManagementPanel').addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeWarehouseManagement();
        }
        if (e.key === 'Tab') {
            const controls = [...get('warehouseManagementPanel').querySelectorAll('button:not(:disabled),input:not(:disabled),summary')].filter(el => el.getClientRects().length);
            if (!controls.length)
                return;
            if (e.shiftKey && document.activeElement === controls[0]) {
                e.preventDefault();
                controls.at(-1).focus();
            }
            else if (!e.shiftKey && document.activeElement === controls.at(-1)) {
                e.preventDefault();
                controls[0].focus();
            }
        }
    });
    get('warehouseActionCancel').onclick = () => {
        get('warehouseManagementAction').hidden = true;
        warehouseAction = null;
        clearWarehousePassword();
    };
    get('warehouseManagementAction').onsubmit = async e => {
        e.preventDefault();
        if (!isSystemAdmin() || !warehouseAction || warehouseWritePending || !layoutEditing)
            return;
        const action = { ...warehouseAction }, value = get('warehouseActionInput').value;
        if (action.action !== 'rename' && value !== action.name) {
            get('warehouseManagementError').textContent = 'Enter the exact warehouse name.';
            return;
        }
        const acknowledged = get('warehouseLegacyAck').checked;
        if (action.historyUnknown && !acknowledged)
            return;
        if (action.action === 'delete' && !get('warehousePassword').value)
            return;
        const previousWarehouse = selectedWarehouseId;
        warehouseWritePending = true;
        get('workspace').inert = true;
        try {
            await apiRequest('/api/stockroom/warehouses/' + action.id, 'PATCH', {
                action: action.action,
                name: value,
                confirmName: value,
                acknowledgeUnknownHistory: acknowledged,
                ...(action.action === 'delete' ? { password: get('warehousePassword').value } : {})
            });
            get('warehouseManagementAction').hidden = true;
            warehouseAction = null;
            clearWarehousePassword();
            if (action.id === previousWarehouse && ['archive', 'delete'].includes(action.action)) {
                clearLayoutHistory();
                selectedObject = null;
                activeRack = '';
                locatedGoodsId = '';
                suitableGoodsId = '';
                pendingRackAssignment = null;
                closeRackAssignment();
            }
            const refreshed = await refreshDatabase();
            if (selectedWarehouseId !== previousWarehouse) {
                clearLayoutHistory();
                selectedObject = null;
                activeRack = '';
                locatedGoodsId = '';
                suitableGoodsId = '';
            }
            warehouseWritePending = false;
            displayGoods();
            renderLayout();
            await loadWarehouseManagement();
            showToast(refreshed ? 'Warehouse updated.' : 'Warehouse updated; refresh before editing again.');
        } catch (error) {
            get('warehouseManagementError').textContent = error.message;
            if (action.action === 'delete') {
                get('warehousePassword').value = '';
                updateWarehouseActionConfirm();
            }
        }
        finally {
            warehouseWritePending = false;
            get('workspace').inert = false;
        }
    };
    get('warehouseSelector').onchange = () => switchWarehouse(Number(get('warehouseSelector').value), '', true);
    get('newWarehouse').onclick = () => {
        if (isSystemAdmin() && layoutEditing && !warehouseWritePending) {
            closeWarehouseManagement(false);
            closeWarehouseSize();
            setRibbonTab('warehouse');
            get('newWarehouseError').textContent = '';
            get('createWarehouseForm').hidden = false;
            get('newWarehouseName').focus();
        }
    };
    get('cancelNewWarehouse').onclick = () => {
        get('createWarehouseForm').hidden = true;
    };
    const sizePreview = () => {
        const c = Number(get('newWarehouseCell').value);
        get('newWarehouseSize').textContent = (Number(get('newWarehouseColumns').value) * c).toFixed(2) + ' m × ' + (Number(get('newWarehouseRows').value) * c).toFixed(2) + ' m';
    };
    for (const id of ['newWarehouseColumns', 'newWarehouseRows', 'newWarehouseCell'])
        get(id).oninput = sizePreview;
    get('createWarehouseForm').onsubmit = async e => {
        e.preventDefault();
        if (!isSystemAdmin() || warehouseWritePending || !layoutEditing)
            return;
        warehouseWritePending = true;
        get('workspace').inert = true;
        try {
            const data = await apiRequest('/api/stockroom/warehouses', 'POST', {
                name: get('newWarehouseName').value,
                columns: Number(get('newWarehouseColumns').value),
                rows: Number(get('newWarehouseRows').value),
                cellMetres: Number(get('newWarehouseCell').value),
                initialLayout: get('newWarehouseLayout').value
            });
            warehouseWritePending = false;
            toggleLayoutEdit();
            switchWarehouse(data.layout.warehouseId);
        }
        catch (error) {
            get('newWarehouseError').textContent = error.message;
        } finally {
            warehouseWritePending = false;
            get('workspace').inert = false;
        }
    };
    get('mapGoodsQuery').oninput = refreshMapGoodsChoices;
    get('mapGoodsSelect').onchange = function() {
        get('mapLocateButton').disabled = !this.value;
        get('mapSuitableButton').disabled = !this.value;
    };
    get('mapSuitableButton').onclick = findSuitableRacks;
    get('zoneMapFilter').onchange = function() {
        suitableGoodsId = '';
        updateZoneFilter();
    };
    get('storageMapFilter').onchange = updateZoneFilter;
    for (const button of get('warehouseRibbon').querySelectorAll('[data-ribbon-tab]'))
        button.onclick = () => setRibbonTab(button.dataset.ribbonTab);
    get('ribbonCloseProperties').onclick = () => {
        selectObject(null, null);
        setRibbonTab('layout');
    };
    get('fitWarehouse').onclick = () => {
        if (drag)
            return;
        const scroll = get('warehouseMap').parentElement;
        mapZoom = Math.max(.15, Math.min(1.6, (scroll.clientWidth - 40) / MAP_WIDTH, (Math.max(320, window.innerHeight * .65) - 40) / MAP_HEIGHT));
        drawMapSize(MAP_WIDTH, MAP_HEIGHT);
        get('zoomLabel').textContent = Math.round(mapZoom * 100) + '%';
    };
    get('toggleRackLegend').onclick = () => {
        const legend = get('rackColorLegend');
        legend.hidden = !legend.hidden;
        get('toggleRackLegend').setAttribute('aria-expanded', String(!legend.hidden));
    };
    get('addFloor').onclick = () => addLayoutObject('floor');
    get('zoneFilterClear').onclick = function() {
        suitableGoodsId = '';
        get('zoneMapFilter').value = 'All';
        get('storageMapFilter').value = 'All';
        updateZoneFilter();
    };
    get('mapLocateForm').onsubmit = function(event) {
        event.preventDefault();
        locateGoodsOnMap(get('mapGoodsSelect').value);
    };
    get('mapLocateClear').onclick = clearMapLocator;
    for (const id of ['rackLevels', 'rackLength', 'rackWidth', 'rackHeight'])
        get(id).oninput = () => {
            updateRackCapacityPreview();
            const l = Number(get('rackLength').value), w = Number(get('rackWidth').value), scale = mapSettings(warehouseLayout).cellMetres;
            if (l > 0 && w > 0) {
                get('objectWidth').value = StockroomPlanner.unitsFromCm(l, scale) / CELL_SIZE;
                get('objectHeight').value = StockroomPlanner.unitsFromCm(w, scale) / CELL_SIZE;
                updateObjectFootprint();
            }
        };
    get('rackLevel').onchange = updateAssignmentCapacity;
    get('rackMax').onclick = fillMaximumQuantity;
    get('assignmentConfigure').onclick = configureActiveRack;
    get('assignmentFindSuitable').onclick = findAssignmentLocations;
    get('assignmentEditGoods').onclick = function() {
        const goods = goodsList.find(g => g.id === get('rackGoodsSelect').value);
        if (!goods || !storageReady)
            return;
        openForm(goods);
        get('goodsLength').focus();
    };
    get('rackCardView').onclick = function() {
        rackView = 'cards';
        refreshRack();
    };
    get('rackRowView').onclick = function() {
        rackView = 'rows';
        refreshRack();
    };
    get('rackAdd').onclick = () => openRackAssignment();
    get('rackRetrieve').onclick = () => openRackAssignment(true);
    get('rackCancel').onclick = closeRackAssignment;
    get('rackGoodsSearch').oninput = refreshRackChoices;
    get('rackLocationFilter').onchange = refreshRackChoices;
    get('rackGoodsSearch').onkeydown = function(event) {
        if (event.key === 'Enter')
            event.preventDefault();
    };
    get('rackGoodsSelect').onchange = updateRackChoice;
    get('rackSource').onchange = updateSource;
    get('rackQuantity').oninput = updateAssignmentCapacity;
    get('rackAssignForm').onsubmit = function(event) {
        event.preventDefault();
        saveRackAssignment(retrievingGoods);
    };
    get('rackRemove').onclick = function() {
        saveRackAssignment(true);
    };
    get('rackTableView').onclick = function() {
        rackView = 'table';
        refreshRack();
    };
    get('rackClear').onclick = function() {
        activeRack = '';
        rackLevelFilter = 'all';
        refreshRack();
    };
    get('rackLevelFilter').onchange = function() {
        filterRackLevel(this.value);
    };
    document.addEventListener('keydown', function(event) {
        if (event.key === 'Escape')
            cancelDrag();
    });
    get('zoomIn').onclick = function() {
        zoomMap(0.2);
    };
    get('zoomOut').onclick = function() {
        zoomMap(-0.2);
    };
    get('showGrid').onchange = function() {
        get('warehouseMap').classList.toggle('no-grid', !this.checked);
    };
    get('editLayout').onclick = toggleLayoutEdit;
    get('undoLayout').onclick = () => changeLayoutHistory(true);
    get('redoLayout').onclick = () => changeLayoutHistory(false);
    document.addEventListener('keydown', function(event) {
        if (!layoutEditing || currentPage !== 'planning' || !get('overlay').hidden || event.altKey || !(event.ctrlKey || event.metaKey))
            return;
        // Do not override the browser's native text-field undo.
        if (event.target.closest('input, textarea, select, [contenteditable]'))
            return;
        const key = event.key.toLowerCase();
        if (key === 'z' || key === 'y') {
            event.preventDefault();
            changeLayoutHistory(key === 'z' && !event.shiftKey);
        }
    });
    get('warehouseSizeButton').onclick = openWarehouseSize;
    get('warehouseSizeCancel').onclick = closeWarehouseSize;
    get('warehouseSizeForm').onsubmit = applyWarehouseSize;
    for (const id of ['warehouseWidth', 'warehouseLength', 'warehouseCell'])
        get(id).oninput = updateWarehouseSizePreview;
    for (const id of ['objectWidth', 'objectHeight'])
        get(id).oninput = updateObjectFootprint;
    get('addZone').onclick = () => addLayoutObject('zone');
    get('addRack').onclick = () => addLayoutObject('rack');
    get('deleteObject').onclick = deleteLayoutObject;
    get('layoutProperties').onsubmit = resizeLayoutObject;
    get('zoneType').onchange = updateZoneTypeFields;
    const map = get('warehouseMap');
    map.onpointerdown = beginDrag;
    map.onpointermove = moveDrag;
    map.onpointerup = finishDrag;
    map.onpointercancel = cancelDrag;
    map.onlostpointercapture = cancelDrag;
    zoomMap(0);
    renderLayout();
}
