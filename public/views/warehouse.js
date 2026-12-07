// Warehouse module: preset rack layout and storage assignment.
let activeRack = '';
let locatedGoodsId = '';

// Show the selected rack below the map, in cards or a spreadsheet-style table.
let rackView = 'cards';
let rackLevelFilter = 'all';
let previousAssignmentKey = '';
let pendingRackAssignment = null;
let retrievingGoods = false;

function refreshRack() {
    if (activeRack && !warehouseLayout.racks.some(rack => rack.id === activeRack)) activeRack = '';
    const panel = get('rackPanel');
    const cards = get('rackDetails');
    const rows = get('rackTableBody');
    const empty = get('rackEmpty');
    panel.hidden = layoutEditing;
    cards.replaceChildren();
    rows.replaceChildren();
    get('rackClear').hidden = !activeRack;
    get('rackAdd').hidden = !activeRack;
    get('rackRetrieve').hidden = !activeRack;
    get('rackRetrieve').disabled = !storageReady || !layoutReady || !rackGoods(activeRack).length;
    get('rackAdd').disabled = !storageReady || !layoutReady;
    if (layoutEditing || !activeRack) closeRackAssignment();
    else if (!get('rackAssignForm').hidden) refreshRackChoices();
    get('rackTitle').textContent = activeRack ? 'Rack ' + activeRack : 'Stored goods';
    const allItems = rackGoods(activeRack);
    const rack = warehouseLayout.racks.find(r => r.id === activeRack);
    updateRackLevelFilter(rack);
    const items = allItems.filter(g => rackLevelFilter === 'all' || g.level === Number(rackLevelFilter));
    items.sort((a,b) => Number(a.level)-Number(b.level) || a.name.localeCompare(b.name));
    const units = allItems.reduce((total, goods) => total + goods.qty, 0);
    get('rackSummary').textContent = activeRack
        ? getZone(activeRack) + ' · ' + new Set(allItems.map(g=>g.id)).size + ' goods types · ' + units + ' units'
        : 'Select a rack on the map to see its goods.';
    renderCapacitySummary();
    empty.hidden = items.length > 0;
    empty.textContent = !activeRack ? 'No rack selected.' : rackLevelFilter === 'all' ? 'No goods stored in this rack.' : 'No goods stored on Level '+rackLevelFilter+'.';
    get('rackLevelCount').textContent = new Set(items.map(g=>g.id)).size+' goods types · '+items.reduce((sum,g)=>sum+g.qty,0)+' units';
    cards.hidden = !items.length || rackView === 'table';
    cards.classList.toggle('list-view', rackView === 'rows');
    get('rackRowView').setAttribute('aria-pressed', String(rackView === 'rows'));
    get('rackTableWrap').hidden = !items.length || rackView !== 'table';
    get('rackCardView').setAttribute('aria-pressed', String(rackView === 'cards'));
    get('rackTableView').setAttribute('aria-pressed', String(rackView === 'table'));
    for (const element of get('warehouseMap').querySelectorAll('.layout-rack')) {
        const active = !layoutEditing && element.dataset.id === activeRack;
        element.classList.toggle('active-rack', active);
        if (layoutEditing) element.removeAttribute('aria-pressed');
        else element.setAttribute('aria-pressed', String(active));
    }
    updateMapLocator();
    for (const goods of items) {
        if (rackView === 'table') rows.appendChild(createGoodsRow(goods, true));
        else cards.appendChild(createCard(goods));
    }
}

// Find all rack locations for a goods record. This is a read-only map filter.
function refreshMapGoodsChoices() {
    const select = get('mapGoodsSelect');
    const previous = select.value;
    const query = get('mapGoodsQuery').value.trim().toLowerCase();
    const matching = goodsList.filter(g => (g.id+' '+g.name+' '+g.category+' '+locationText(g)).toLowerCase().includes(query));
    matching.sort((a,b) => a.name.localeCompare(b.name));
    select.replaceChildren(new Option('Select goods', ''));
    for (const g of matching) select.add(new Option(g.id+' · '+g.name, g.id));
    select.value = matching.some(g=>g.id===previous) ? previous : matching.length===1 ? matching[0].id : '';
    get('mapSearchCount').textContent = matching.length+' matching goods';
    select.disabled = !matching.length;
    get('mapLocateButton').disabled = !select.value;
}

function mapAllocations(id) {
    return allocationsFor(id).filter(a => warehouseLayout.racks.some(r=>r.id===a.rackId));
}

function updateMapLocator() {
    get('mapLocator').hidden = layoutEditing;
    refreshMapGoodsChoices();
    const goods = goodsList.find(g=>g.id===locatedGoodsId);
    if (!goods) locatedGoodsId = '';
    const locations = goods && !layoutEditing ? mapAllocations(goods.id) : [];
    const rackIds = [...new Set(locations.map(a=>a.rackId))];
    for (const element of get('warehouseMap').querySelectorAll('.layout-rack')) {
        const matches = rackIds.includes(element.dataset.id);
        element.classList.toggle('located-rack', matches);
        element.setAttribute('aria-label', 'Rack '+element.dataset.id+(matches ? ' — contains '+goods.name : ''));
    }
    get('mapLocateResult').hidden = !goods || layoutEditing;
    if (!goods || layoutEditing) return;
    get('mapLocateTitle').textContent = goods.name+' · '+goods.id;
    const missing = allocationsFor(goods.id).length - locations.length;
    const mapped = locations.reduce((sum,a)=>sum+a.qty,0);
    get('mapLocateSummary').textContent = (rackIds.length ? rackIds.length+' matching racks · '+mapped+' '+unitText({...goods,qty:mapped})+' located' : 'No storage locations found on the map')+' · '+unassignedQuantity(goods)+' unassigned'+(missing?' · '+missing+' allocation(s) refer to missing racks':'');
    const links = get('mapLocateRacks');
    links.replaceChildren();
    for (const id of rackIds) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'map-result-rack';
        button.dataset.locatedRack = id;
        const details = locations.filter(a=>a.rackId===id).sort((a,b)=>a.level-b.level);
        button.textContent = id+' · '+getZone(id)+' · '+details.map(a=>'L'+a.level+': '+a.qty+' '+unitText({...goods,qty:a.qty})).join(' / ');
        button.setAttribute('aria-pressed', String(activeRack===id));
        button.onclick = function() { selectLocatedRack(id); };
        links.appendChild(button);
    }
    get('mapLocateLegend').hidden = !rackIds.length;
}

function selectLocatedRack(id) {
    closeRackAssignment();
    activeRack = id;
    rackLevelFilter = 'all';
    refreshRack();
    const element = Array.from(get('warehouseMap').querySelectorAll('.layout-rack')).find(e=>e.dataset.id===id);
    if (element) {
        element.scrollIntoView({block:'nearest',inline:'nearest'});
        element.focus({preventScroll:true});
    }
}

function locateGoodsOnMap(id) {
    const goods = goodsList.find(g=>g.id===id);
    if (!goods) return;
    if (currentPage !== 'planning') navigate('planning');
    else closeDrawer();
    if (layoutEditing) {
        pendingRackAssignment = null;
        toggleLayoutEdit();
    }
    closeRackAssignment();
    locatedGoodsId = id;
    get('mapGoodsQuery').value = '';
    refreshMapGoodsChoices();
    get('mapGoodsSelect').value = id;
    const first = mapAllocations(id)[0];
    activeRack = first ? first.rackId : '';
    rackLevelFilter = 'all';
    refreshRack();
    get('mapLocator').scrollIntoView({block:'start'});
}

function clearMapLocator() {
    locatedGoodsId = '';
    get('mapGoodsQuery').value = '';
    get('mapGoodsSelect').value = '';
    refreshRack();
}

// The level filter affects only the displayed rack contents, never the stock.
function updateRackLevelFilter(rack) {
    const select = get('rackLevelFilter');
    get('rackLevelToolbar').hidden = !rack || layoutEditing;
    if (!rack || Number(rackLevelFilter) > rackLevels(rack)) rackLevelFilter = 'all';
    select.replaceChildren(new Option('All levels','all'));
    if (rack) {
        for (let i=1;i<=rackLevels(rack);i++) select.add(new Option('Level '+i,String(i)));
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
    const select=get('rackGoodsSelect'), previous=select.value;
    const query=get('rackGoodsSearch').value.trim().toLowerCase(), filter=get('rackLocationFilter').value;
    const matching=goodsList.filter(g=> {
        if (![g.id,g.name,g.category,locationText(g)].join(' ').toLowerCase().includes(query)) return false;
        if (filter==='unassigned') return unassignedQuantity(g)>0;
        if (filter==='assigned') return allocatedQuantity(g.id)>0;
        if (filter==='current') return allocationsFor(g.id).some(a=>a.rackId===activeRack);
        return g.qty>0;
    }).sort((a,b)=>Number(unassignedQuantity(b)>0)-Number(unassignedQuantity(a)>0)||a.name.localeCompare(b.name));
    select.replaceChildren();
    for (const g of matching) select.add(new Option(g.id+' · '+g.name+' — '+unassignedQuantity(g)+' unassigned / '+g.qty+' total',g.id));
    // Fit the result list to its contents, up to five visible rows.
    select.size=Math.max(1,Math.min(5,matching.length));
    select.value=matching.some(g=>g.id===previous)?previous:matching.length===1?matching[0].id:'';
    select.disabled=!matching.length;
    if (!matching.length) select.add(new Option('No matching goods',''));
    get('rackSearchCount').textContent=matching.length+' matching goods · '+goodsList.filter(g=>unassignedQuantity(g)>0).length+' with unassigned stock';
    updateRackChoice();
}
function chosenSource() {
    const value=get('rackSource').value;
    return value && value!=='unassigned' ? JSON.parse(value) : null;
}
function updateRackChoice() {
    const goods=goodsList.find(g=>g.id===get('rackGoodsSelect').value);
    const source=get('rackSource'), previous=source.value;
    const sameGoods=goods && previousAssignmentKey.startsWith(activeRack+'|'+goods.id+'|');
    source.replaceChildren();
    if (goods) {
        if (!retrievingGoods && unassignedQuantity(goods)>0) source.add(new Option('Unassigned · '+unassignedQuantity(goods)+' available','unassigned'));
        for (const a of allocationsFor(goods.id).filter(a=>!retrievingGoods || a.rackId===activeRack)) source.add(new Option(getZone(a.rackId)+' / '+a.rackId+' · L'+a.level+' · '+a.qty+' available',JSON.stringify({rackId:a.rackId,level:a.level})));
        if (sameGoods && Array.from(source.options).some(o=>o.value===previous)) source.value=previous;
        else if (get('rackLocationFilter').value==='current') {
            const a=allocationsFor(goods.id).find(a=>a.rackId===activeRack);
            if (a) source.value=JSON.stringify({rackId:a.rackId,level:a.level});
        }
    }
    get('rackCurrentLocation').textContent=goods ? 'Total: '+goods.qty+' · Allocated: '+allocatedQuantity(goods.id)+' · Unassigned: '+unassignedQuantity(goods) : 'Select a goods record.';
    updateSource();
}
function updateSource() {
    const goods=goodsList.find(g=>g.id===get('rackGoodsSelect').value), source=chosenSource();
    const available=goods ? (source ? allocationsFor(goods.id).find(a=>a.rackId===source.rackId&&a.level===source.level)?.qty||0 : unassignedQuantity(goods)) : 0;
    const key=goods?activeRack+'|'+goods.id+'|'+get('rackSource').value:'';
    get('rackQuantity').max=available;
    if (key!==previousAssignmentKey || !available) get('rackQuantity').value=available>0?1:'';
    previousAssignmentKey=key;
    get('rackSource').disabled=!goods || !available;
    get('rackAvailable').textContent=goods?available+' available from source':'';
    get('rackQuantity').disabled=!available;
    get('rackRemove').hidden=!source||source.rackId!==activeRack;
    get('rackRemove').disabled=!available;
    get('rackSave').disabled=!available||!storageReady||!layoutReady;
    get('rackAssignError').textContent='';
    updateAssignmentCapacity();
}
function openRackAssignment(retrieve = false) {
    if (!activeRack||layoutEditing||!storageReady||!layoutReady) return;
    previousAssignmentKey='';
    get('rackAssignForm').reset();
    retrievingGoods = retrieve === true;
    get('rackLocationFilter').disabled = retrievingGoods;
    if (retrievingGoods) get('rackLocationFilter').value = 'current';
    get('destinationLevelField').hidden = retrievingGoods;
    get('rackLevel').disabled = retrievingGoods;
    get('rackSave').hidden = retrievingGoods;
    get('rackRemove').textContent = retrievingGoods ? 'Retrieve quantity' : 'Unassign quantity';
    const rack=warehouseLayout.racks.find(r=>r.id===activeRack);
    get('rackLevel').replaceChildren();
    for(let i=1;i<=rackLevels(rack);i++) get('rackLevel').add(new Option('Level '+i,i));
    if (rackLevelFilter !== 'all') get('rackLevel').value = rackLevelFilter;
    get('rackGoodsSelect').selectedIndex=-1;
    get('rackAssignTitle').textContent=retrievingGoods ? 'Retrieve goods from '+activeRack+' to unassigned' : 'Store / move goods to '+activeRack;
    get('rackAssignForm').hidden=false;
    refreshRackChoices();
    get('rackGoodsSearch').focus();
}
async function saveRackAssignment(remove) {
    const goods=goodsList.find(g=>g.id===get('rackGoodsSelect').value), source=chosenSource();
    const qty=Number(get('rackQuantity').value), level=Number(get('rackLevel').value);
    if (warehouseWritePending||!goods||layoutEditing||!layoutReady||!storageReady||!activeRack) return;
    if (retrievingGoods && !remove) return;
    if (remove&&(!source||source.rackId!==activeRack)) return;
    try {
        if (!await saveLocationMove(goods.id,source,remove?null:{rackId:activeRack,level},qty)) throw new Error('Could not save. No changes were made.');
        closeRackAssignment(); refreshRack(); displayGoods();
        showToast(remove?'Goods retrieved to unassigned stock.':'Storage quantity saved.');
    } catch(error) { get('rackAssignError').textContent=error.message; }
}

let mapZoom = 1;
let layoutEditing = false;
let selectedObject = null;
let drag = null;
// Only layout edits are recorded. Stock quantities and assignments are never undone.
const LAYOUT_HISTORY_LIMIT = 30;
const undoLayouts = [];
const redoLayouts = [];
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
    if (!requireAdmin()) return;
    if (warehouseWritePending || !layoutEditing || currentPage !== 'planning') return;
    if (drag) cancelDrag();
    const from = undo ? undoLayouts : redoLayouts;
    const to = undo ? redoLayouts : undoLayouts;
    if (!from.length) return;
    const before = copyLayout();
    const next = JSON.parse(JSON.stringify(from[from.length - 1]));
    // Never reuse an ID, even after undoing creation and branching into new edits.
    next.nextRack = Math.max(next.nextRack, before.nextRack);
    next.nextZone = Math.max(next.nextZone, before.nextZone);
    if (!validLayout(next) || goodsLocations.some(a => {
        const rack = next.racks.find(r => r.id === a.rackId);
        return !rack || a.level > rackLevels(rack);
    })) { layoutMessage('Cannot restore this layout because current storage assignments would be invalid.'); return; }
    try { await saveLayout(next); } catch(e) { layoutMessage(e.message); return; }
    from.pop();
    to.push(before);
    if (to.length > LAYOUT_HISTORY_LIMIT) to.shift();
    if (!objectIn(next, selectedObject)) selectedObject = null;
    closeWarehouseSize();
    layoutMessage('');
    renderLayout();
    displayGoods();
    updateLayoutHistoryButtons();
    showToast(undo ? 'Layout change undone.' : 'Layout change redone.');
}

// Geometry uses logical grid coordinates. Zoom only changes how it is drawn.
function overlap(a, b) {
    return a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
}
function inside(a, b, topMargin = 0) {
    return a.x >= b.x && a.y >= b.y+topMargin && a.x+a.w <= b.x+b.w && a.y+a.h <= b.y+b.h;
}
function copyLayout() { return JSON.parse(JSON.stringify(warehouseLayout)); }
function objectIn(layout, selection) {
    if (!selection) return null;
    return layout[selection.kind === 'zone' ? 'zones' : 'racks'].find(item => item.id === selection.id);
}
function validLayout(layout) {
    const settings=mapSettings(layout);
    if (!validMapSettings(settings)) return false;
    const bounds = {x:0,y:0,w:settings.columns*CELL_SIZE,h:settings.rows*CELL_SIZE};
    for (const zone of layout.zones) {
        if (!inside(zone,bounds) || zone.w < 80 || zone.h < 60) return false;
        if (layout.zones.some(other => other.id !== zone.id && overlap(zone,other))) return false;
    }
    for (const rack of layout.racks) {
        const zone = layout.zones.find(z => z.id === rack.zoneId);
        if (!zone || !inside(rack,zone,CELL_SIZE) || rack.w < 40 || rack.h < 40) return false;
        if (layout.racks.some(other => other.id !== rack.id && overlap(rack,other))) return false;
    }
    return true;
}
function layoutMessage(message) {
    get('layoutError').textContent = message;
    get('layoutError').hidden = !message;
}
async function commitLayout(next, message) {
    if (warehouseWritePending || !layoutEditing || !isAdmin()) return false;
    if (!validLayout(next)) { layoutMessage('Objects cannot overlap, leave the warehouse, or leave their storage zone.'); return false; }
    const before = copyLayout();
    const changed = JSON.stringify(before) !== JSON.stringify(next);
    if (!changed) return true;
    try { await saveLayout(next); } catch(e) { layoutMessage(e.message); return false; }
    if (layoutEditing && changed) {
        undoLayouts.push(before);
        if (undoLayouts.length > LAYOUT_HISTORY_LIMIT) undoLayouts.shift();
        redoLayouts.length = 0;
    }
    updateLayoutHistoryButtons();
    layoutMessage('');
    renderLayout();
    displayGoods();
    if (message) showToast(message);
    return true;
}
function positionObject(element, item, width = MAP_WIDTH, height = MAP_HEIGHT) {
    element.style.left = item.x / width * 100 + '%';
    element.style.top = item.y / height * 100 + '%';
    element.style.width = item.w / width * 100 + '%';
    element.style.height = item.h / height * 100 + '%';
}
// Eight handles around the selected rectangle; the opposite edge stays fixed.
function addResizeHandles(element, isMap = false) {
    for (const direction of ['nw','n','ne','w','e','sw','s','se']) {
        const handle = document.createElement('span');
        handle.className = 'resize-handle resize-' + direction + (isMap ? ' warehouse-resize' : '');
        handle.dataset.resize = direction;
        handle.setAttribute('aria-hidden','true');
        handle.title = isMap ? 'Drag to resize warehouse' : 'Drag to resize object';
        element.appendChild(handle);
    }
}
function renderLayout() {
    get('editLayout').disabled = warehouseWritePending || (!layoutEditing && !storageReady);
    get('warehouseWarning').hidden = storageReady;
    get('warehouseWarning').textContent = storageReady ? '' : 'Database unavailable. Showing last loaded layout; editing is unavailable.';
    zoomMap(0);
    const map = get('warehouseMap');
    map.innerHTML = '';
    map.classList.remove('invalid-map');
    map.style.transform = '';
    map.classList.toggle('selected-map',layoutEditing && !selectedObject);
    for (const kind of ['zone','rack']) {
        const items = kind === 'zone' ? warehouseLayout.zones : warehouseLayout.racks;
        for (const item of items) {
            const element = document.createElement(kind === 'zone' ? 'div' : 'button');
            element.className = 'layout-object layout-' + kind;
            element.dataset.kind = kind;
            element.dataset.id = item.id;
            element.textContent = kind === 'zone' ? item.name : item.id;
            if (kind === 'zone') element.tabIndex = layoutEditing ? 0 : -1;
            else element.type = 'button';
            const zoneId = kind === 'zone' ? item.id : item.zoneId;
            if (warehouseLayout.zones.findIndex(z => z.id === zoneId) % 2 === 1) element.classList.add('blue');
            if (selectedObject && selectedObject.kind === kind && selectedObject.id === item.id && layoutEditing) element.classList.add('selected-object');
            positionObject(element,item);
            element.onclick = function(event) {
                if (layoutEditing) {
                    if (event.detail === 0) selectObject(kind,item.id);
                } else if (kind === 'rack') {
                    closeRackAssignment();
                    if (activeRack !== item.id) rackLevelFilter = 'all';
                    activeRack = item.id;
                    refreshRack();
                }
            };
            if (kind === 'zone') element.onkeydown = function(event) {
                if (layoutEditing && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); selectObject(kind,item.id); }
            };
            if (layoutEditing) addResizeHandles(element);
            map.appendChild(element);
        }
    }
    if (layoutEditing) addResizeHandles(map,true);
    get('layoutCount').textContent = warehouseLayout.zones.length+' zones · '+warehouseLayout.racks.length+' racks';
    renderWarehouseScale();
    updateProperties();
    refreshRack();
}
function selectObject(kind,id) {
    selectedObject = kind ? {kind,id} : null;
    get('warehouseMap').classList.toggle('selected-map',layoutEditing && !selectedObject);
    for (const element of get('warehouseMap').children) {
        element.classList.toggle('selected-object', Boolean(kind) && element.dataset.kind === kind && element.dataset.id === id);
    }
    updateProperties();
}
function updateProperties() {
    const item = objectIn(warehouseLayout,selectedObject);
    const visible = layoutEditing && Boolean(item);
    get('layoutProperties').hidden = !visible;
    get('deleteObject').disabled = !visible;
    if (!visible) return;
    const isZone = selectedObject.kind === 'zone';
    get('objectTitle').textContent = isZone ? 'Zone properties' : item.id+' properties';
    get('zoneNameField').hidden = !isZone;
    get('rackCapacityFields').hidden = isZone;
    for (const id of ['rackLevels','rackLength','rackWidth','rackHeight']) get(id).disabled = isZone;
    if (!isZone) {
        get('rackLevels').value = rackLevels(item);
        get('rackLength').value = item.lengthCm ?? '';
        get('rackWidth').value = item.widthCm ?? '';
        get('rackHeight').value = item.heightCm ?? '';
        updateRackCapacityPreview();
    }
    get('zoneName').value = isZone ? item.name : '';
    get('objectWidth').min = isZone ? 4 : 2;
    get('objectHeight').min = isZone ? 3 : 2;
    get('objectWidth').max = mapSettings(warehouseLayout).columns;
    get('objectHeight').max = mapSettings(warehouseLayout).rows;
    get('objectWidth').value = item.w/CELL_SIZE;
    get('objectHeight').value = item.h/CELL_SIZE;
    updateObjectFootprint();
}
function toggleLayoutEdit() {
    if (!requireAdmin()) return;
    if (warehouseWritePending || (!layoutEditing && (!layoutReady || !storageReady))) return;
    if (drag) cancelDrag();
    layoutEditing = !layoutEditing;
    clearLayoutHistory();
    selectedObject = null;
    get('editLayout').textContent = layoutEditing ? 'Done editing' : 'Edit layout';
    get('layoutMode').textContent = layoutEditing ? 'Planning mode' : 'Storage mode';
    get('layoutTools').hidden = !layoutEditing;
    closeWarehouseSize();
    get('warehouseMap').classList.toggle('editing',layoutEditing);
    get('layoutHelp').textContent = layoutEditing ? 'Select an object or blank floor · Drag 8 handles to resize · Auto-saved' : 'Click a rack to inspect contents';
    get('layoutIntro').textContent = layoutEditing ? 'Arrange zones and racks without overlapping.' : 'Select a rack to check its stored goods.';
    layoutMessage('');
    renderLayout();
    // Return to the assignment after configuring the selected rack.
    if (!layoutEditing && pendingRackAssignment) {
        const draft=pendingRackAssignment; pendingRackAssignment=null;
        if (activeRack===draft.rack && !get('planning').hidden) {
            openRackAssignment();
            get('rackGoodsSearch').value=draft.query;
            get('rackLocationFilter').value=draft.filter;
            refreshRackChoices();
            if (Array.from(get('rackGoodsSelect').options).some(o=>o.value===draft.goods)) {
                get('rackGoodsSelect').value=draft.goods;
                updateRackChoice();
                if (Array.from(get('rackSource').options).some(o=>o.value===draft.source)) {
                    get('rackSource').value=draft.source;
                    updateSource();
                }
                if (Array.from(get('rackLevel').options).some(o=>o.value===draft.level)) get('rackLevel').value=draft.level;
                get('rackQuantity').value=draft.quantity;
                updateAssignmentCapacity();
            }
            get('rackAssignForm').scrollIntoView({block:'nearest'});
        }
    }
    if (!layoutEditing && databaseSyncTimer!==null) scheduleDatabaseCheck();
}
// Warehouse size is independent of the physical inside dimensions of each rack.
function metresText(number) {
    return Number(number.toFixed(6)).toLocaleString('en',{maximumFractionDigits:6});
}
function renderWarehouseScale() {
    const settings=mapSettings(warehouseLayout);
    get('warehouseScale').textContent=metresText(settings.columns*settings.cellMetres)+' × '+metresText(settings.rows*settings.cellMetres)+' m · '+settings.columns+' × '+settings.rows+' cells · '+metresText(settings.cellMetres)+' m/cell'+(warehouseLayout.mapSettings?'':' (default scale)');
}
function updateObjectFootprint() {
    const scale=mapSettings(warehouseLayout).cellMetres;
    const width=Number(get('objectWidth').value)*scale;
    const height=Number(get('objectHeight').value)*scale;
    get('objectFootprint').textContent=width>0&&height>0?'Estimated floor footprint: '+metresText(width)+' × '+metresText(height)+' m.':'Enter valid grid dimensions.';
}
function closeWarehouseSize() {
    get('warehouseSizeForm').hidden=true;
    get('warehouseSizeButton').setAttribute('aria-expanded','false');
}
function openWarehouseSize() {
    if (!layoutEditing || !storageReady || !layoutReady) return;
    if (!get('warehouseSizeForm').hidden) { closeWarehouseSize(); return; }
    const settings=mapSettings(warehouseLayout);
    get('warehouseWidth').value=Number((settings.columns*settings.cellMetres).toFixed(6));
    get('warehouseLength').value=Number((settings.rows*settings.cellMetres).toFixed(6));
    get('warehouseCell').value=settings.cellMetres;
    get('warehouseSizeError').hidden=true;
    get('warehouseSizeForm').hidden=false;
    get('warehouseSizeButton').setAttribute('aria-expanded','true');
    updateWarehouseSizePreview();
}
function readWarehouseSize() {
    const width=Number(get('warehouseWidth').value);
    const length=Number(get('warehouseLength').value);
    const cellMetres=Number(get('warehouseCell').value);
    const columns=Math.round(width/cellMetres);
    const rows=Math.round(length/cellMetres);
    const settings={columns,rows,cellMetres};
    if (!validMapSettings(settings) || Math.abs(width-columns*cellMetres)>1e-7 || Math.abs(length-rows*cellMetres)>1e-7) return null;
    return settings;
}
function updateWarehouseSizePreview() {
    const settings=readWarehouseSize();
    get('warehouseSizeError').hidden=true;
    get('warehouseSizePreview').textContent=settings ? settings.columns+' × '+settings.rows+' grid cells · '+metresText(settings.columns*settings.rows*settings.cellMetres**2)+' m² floor area' : 'Use 4–120 columns and 3–120 rows. Grid cell: 0.1–5 m. Both sides must divide exactly by the cell size.';
}
async function applyWarehouseSize(event) {
    event.preventDefault();
    if (!layoutEditing || !storageReady || !layoutReady) return;
    if (drag) cancelDrag();
    const error=get('warehouseSizeError');
    const settings=readWarehouseSize();
    function reject(message) { error.textContent=message; error.hidden=false; }
    if (!settings) { reject('Invalid dimensions. Check the grid cell size and number of cells.'); return; }
    const next=copyLayout();
    next.mapSettings=settings;
    const outside=[...next.zones,...next.racks].filter(item=>item.x+item.w>settings.columns*CELL_SIZE || item.y+item.h>settings.rows*CELL_SIZE || item.x<0 || item.y<0);
    if (outside.length) {
        reject('Cannot shrink the warehouse: '+outside.map(item=>item.name||item.id).join(', ')+' would be outside the new boundary. Move or resize them first.');
        return;
    }
    if (await commitLayout(next,'Warehouse size saved.')) closeWarehouseSize();
    else reject(get('layoutError').textContent || 'Warehouse size could not be saved.');
}

function configureActiveRack() {
    if (!requireAdmin()) return;
    if (!activeRack || layoutEditing || !layoutReady || !storageReady) return;
    if (!get('rackAssignForm').hidden) pendingRackAssignment={rack:activeRack,query:get('rackGoodsSearch').value,filter:get('rackLocationFilter').value,goods:get('rackGoodsSelect').value,source:get('rackSource').value,level:get('rackLevel').value,quantity:get('rackQuantity').value};
    toggleLayoutEdit();
    selectObject('rack',activeRack);
    get('layoutProperties').scrollIntoView({block:'start'});
    get('rackLength').focus({preventScroll:true});
}
async function addLayoutObject(kind) {
    if (warehouseWritePending || !layoutEditing) return;
    const next = copyLayout();
    const isZone = kind === 'zone';
    const id = isZone ? 'Z'+next.nextZone : 'R'+String(next.nextRack).padStart(2,'0');
    let areas = isZone ? [{x:0,y:0,w:MAP_WIDTH,h:MAP_HEIGHT}] : next.zones;
    if (!isZone && selectedObject) {
        const selected = objectIn(next,selectedObject);
        const preferred = selectedObject.kind === 'zone' ? selected.id : selected.zoneId;
        areas = areas.filter(z => z.id === preferred);
    }
    const w = isZone ? 160 : 80, h = isZone ? 80 : 60;
    for (const area of areas) {
        const top = area.y+(isZone ? 0 : CELL_SIZE);
        for (let y = Math.ceil(top/CELL_SIZE)*CELL_SIZE; y+h <= area.y+area.h; y+=CELL_SIZE) {
            for (let x = Math.ceil(area.x/CELL_SIZE)*CELL_SIZE; x+w <= area.x+area.w; x+=CELL_SIZE) {
                const item = {id,x,y,w,h};
                if (isZone) item.name = 'Zone '+next.nextZone;
                else { item.zoneId = area.id; item.levels = 3; }
                const list = isZone ? next.zones : next.racks;
                list.push(item);
                if (validLayout(next)) {
                    if (isZone) next.nextZone++; else next.nextRack++;
                    if (await commitLayout(next, isZone ? 'Zone created.' : 'Rack created.')) selectObject(kind,id);
                    return;
                }
                list.pop();
            }
        }
    }
    layoutMessage(isZone ? 'No free space for a new zone. Move or resize an existing zone.' : 'No free space in the selected zone. Resize it or choose another zone.');
}
async function deleteLayoutObject() {
    if (warehouseWritePending || !layoutEditing) return;
    const item = objectIn(warehouseLayout,selectedObject);
    if (!item) return;
    const isZone = selectedObject.kind === 'zone';
    if (isZone && warehouseLayout.racks.some(r => r.zoneId === item.id)) {
        layoutMessage('Move or delete all racks in this zone first.'); return;
    }
    if (!isZone && goodsLocations.some(a => a.rackId === item.id)) {
        layoutMessage('This rack contains goods. Unassign or move them before deleting the rack.'); return;
    }
    if (!confirm('Delete '+(isZone ? item.name : item.id)+'?')) return;
    const next = copyLayout();
    const key = isZone ? 'zones' : 'racks';
    next[key] = next[key].filter(o => o.id !== item.id);
    if (await commitLayout(next,'Object deleted.')) { selectedObject = null; renderLayout(); }
}
async function resizeLayoutObject(event) {
    event.preventDefault();
    const next = copyLayout();
    const item = objectIn(next,selectedObject);
    if (!item) return;
    const snap = get('snapGrid').checked;
    const dimension = value => snap ? Math.round(value)*CELL_SIZE : Math.round(value*CELL_SIZE);
    item.w = dimension(Number(get('objectWidth').value));
    item.h = dimension(Number(get('objectHeight').value));
    if (selectedObject.kind === 'zone') {
        const name = get('zoneName').value.trim();
        if (!name) { layoutMessage('Enter a zone name.'); return; }
        if (next.zones.some(z => z.id !== item.id && z.name.toLowerCase() === name.toLowerCase())) { layoutMessage('Zone name already exists.'); return; }
        item.name = name;
    } else {
        const levels = Number(get('rackLevels').value);
        if (!Number.isInteger(levels) || levels<1 || levels>20) { layoutMessage('Enter 1–20 levels.'); return; }
        if (goodsLocations.some(a=>a.rackId===item.id && a.level>levels)) { layoutMessage('Move goods from levels that would be removed first.'); return; }
        item.levels = levels;
        const fields = ['rackLength','rackWidth','rackHeight'].map(id=>get(id).value);
        if (fields.every(v=>v==='') && !hasDimensions(item)) { /* Legacy or new unconfigured rack. */ }
        else {
            [item.lengthCm,item.widthCm,item.heightCm] = fields.map(Number);
            if (!hasDimensions(item)) { layoutMessage('Enter all three valid physical dimensions.'); return; }
            for (const goods of rackGoods(item.id).filter(g=>hasDimensions(g))) {
                const error = capacityError(goods,item,Number(goods.level),goodsList,true,goods.id);
                if (error) { layoutMessage(goods.name+': '+error); return; }
            }
        }
    }
    await commitLayout(next,'Properties saved.');
}
// Use the initial zoom and scroll position so a changing map size does not
// change the drag coordinate system. All geometry stays in logical map units.
function dragDelta(event, state) {
    const scroll = get('warehouseMap').parentElement;
    return {
        x:(event.clientX-state.startX+scroll.scrollLeft-state.scrollX)/state.zoom,
        y:(event.clientY-state.startY+scroll.scrollTop-state.scrollY)/state.zoom
    };
}
function beginDrag(event) {
    if (warehouseWritePending || !layoutEditing || drag || event.button !== 0) return;
    const handle = event.target.closest('.resize-handle');
    const element = event.target.closest('.layout-object');
    const isMap = handle && handle.classList.contains('warehouse-resize');
    if (!element && !isMap) {
        if (event.target === get('warehouseMap')) selectObject(null,null);
        return;
    }
    event.preventDefault();
    if (isMap) selectObject(null,null);
    if (element) selectObject(element.dataset.kind,element.dataset.id);
    const map = get('warehouseMap'), scroll = map.parentElement;
    drag = {
        pointerId:event.pointerId, startX:event.clientX, startY:event.clientY,
        scrollX:scroll.scrollLeft, scrollY:scroll.scrollTop, zoom:mapZoom,
        selection:isMap ? null : {...selectedObject},
        mode:isMap ? 'warehouse' : handle ? 'resize' : 'move',
        direction:handle ? handle.dataset.resize : '', next:null, valid:true
    };
    map.setPointerCapture(event.pointerId);
    layoutMessage('');
}
function moveDrag(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = dragDelta(event,drag);
    const next = copyLayout();
    const snap = get('snapGrid').checked ? CELL_SIZE : 1;
    const round = value => Math.round(value/snap)*snap;
    const east = drag.direction.includes('e'), west = drag.direction.includes('w');
    const south = drag.direction.includes('s'), north = drag.direction.includes('n');
    let width = MAP_WIDTH, height = MAP_HEIGHT;
    if (drag.mode === 'warehouse') {
        // Warehouse dimensions always use whole cells, even with snapping off.
        const settings = {...mapSettings(next)};
        if (east || west) settings.columns = Math.max(4,Math.min(120,Math.round((MAP_WIDTH+(west?-delta.x:delta.x))/CELL_SIZE)));
        if (south || north) settings.rows = Math.max(3,Math.min(120,Math.round((MAP_HEIGHT+(north?-delta.y:delta.y))/CELL_SIZE)));
        next.mapSettings = settings;
        width = settings.columns*CELL_SIZE;
        height = settings.rows*CELL_SIZE;
        // Left/top resize changes the origin, not the distances between objects.
        const offsetX = west ? MAP_WIDTH-width : 0;
        const offsetY = north ? MAP_HEIGHT-height : 0;
        for (const object of [...next.zones,...next.racks]) {
            object.x -= offsetX; object.y -= offsetY;
        }
        drawMapSize(width,height);
        get('warehouseMap').style.transform = `translate(${offsetX*mapZoom}px, ${offsetY*mapZoom}px)`;
        get('warehouseScale').textContent = metresText(settings.columns*settings.cellMetres)+' × '+metresText(settings.rows*settings.cellMetres)+' m · '+settings.columns+' × '+settings.rows+' cells (preview)';
    } else {
        const item = objectIn(next,drag.selection);
        const before = objectIn(warehouseLayout,drag.selection);
        const isZone = drag.selection.kind === 'zone';
        if (drag.mode === 'resize') {
            if (east || west) item.w = Math.max(isZone?80:40,round(before.w+(west?-delta.x:delta.x)));
            if (south || north) item.h = Math.max(isZone?60:40,round(before.h+(north?-delta.y:delta.y)));
            if (west) item.x = before.x+before.w-item.w;
            if (north) item.y = before.y+before.h-item.h;
            // Resizing a rack changes its drawing only, not its physical volume.
            get('objectWidth').value = item.w/CELL_SIZE;
            get('objectHeight').value = item.h/CELL_SIZE;
            updateObjectFootprint();
        } else {
            item.x = round(before.x+delta.x);
            item.y = round(before.y+delta.y);
            if (isZone) {
                for (const rack of next.racks.filter(r => r.zoneId === item.id)) { rack.x += item.x-before.x; rack.y += item.y-before.y; }
            } else {
                const zone = next.zones.find(z => inside(item,z,CELL_SIZE));
                if (zone) item.zoneId = zone.id;
            }
        }
    }
    drag.next = next;
    drag.valid = validLayout(next);
    const map = get('warehouseMap');
    map.classList.toggle('invalid-map',drag.mode==='warehouse' && !drag.valid);
    for (const element of map.querySelectorAll('.layout-object')) {
        const candidate = objectIn(next,{kind:element.dataset.kind,id:element.dataset.id});
        positionObject(element,candidate,width,height);
        element.classList.toggle('invalid-object',!drag.valid && (drag.mode==='warehouse' ? !inside(candidate,{x:0,y:0,w:width,h:height}) : element.classList.contains('selected-object')));
    }
}
async function finishDrag(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const pending = drag; drag = null;
    const map = get('warehouseMap');
    if (map.hasPointerCapture(event.pointerId)) map.releasePointerCapture(event.pointerId);
    if (pending.next && pending.valid) {
        if (await commitLayout(pending.next,'')) {
            if (pending.mode === 'warehouse') closeWarehouseSize();
        } else renderLayout();
    } else {
        renderLayout();
        if (pending.next) layoutMessage(pending.mode==='warehouse' ? 'Cannot shrink the warehouse: existing zones or racks would be outside. Previous size restored.' : pending.mode==='resize' ? 'Invalid size. Objects cannot overlap or leave their boundaries. Previous size restored.' : 'Invalid position. The object returned to its previous location.');
    }
}
function cancelDrag() {
    if (!drag) return;
    const pointer = drag.pointerId; drag = null;
    const map = get('warehouseMap');
    if (map.hasPointerCapture(pointer)) map.releasePointerCapture(pointer);
    renderLayout();
}
function drawMapSize(width,height) {
    const map = get('warehouseMap');
    map.style.width = width*mapZoom+'px';
    map.style.height = height*mapZoom+'px';
    map.style.backgroundSize = CELL_SIZE*mapZoom+'px '+CELL_SIZE*mapZoom+'px';
}
function zoomMap(change) {
    if (drag && change) return;
    mapZoom = Math.max(0.6, Math.min(1.6, Math.round((mapZoom+change)*10)/10));
    drawMapSize(MAP_WIDTH,MAP_HEIGHT);
    get('zoomLabel').textContent = Math.round(mapZoom*100)+'%';
}
function updateRackCapacityPreview() {
    const item = {lengthCm:Number(get('rackLength').value),widthCm:Number(get('rackWidth').value),heightCm:Number(get('rackHeight').value)};
    get('rackCapacityPreview').textContent = hasDimensions(item) ? cubicMetres(volume(item))+' per level · '+cubicMetres(volume(item)*Number(get('rackLevels').value))+' total' : 'Capacity not configured.';
}
function renderCapacitySummary() {
    const panel = get('rackCapacitySummary');
    panel.replaceChildren();
    const rack = warehouseLayout.racks.find(r=>r.id===activeRack);
    panel.hidden = !rack || layoutEditing;
    if (panel.hidden) return;
    const heading = document.createElement('b');
    heading.textContent='Storage volume · '+rackLevels(rack)+' levels';
    panel.append(heading);
    if (!hasDimensions(rack)) {
        const msg=document.createElement('p'); msg.className='muted'; msg.textContent='Physical dimensions not configured. Set them before assigning goods.'; panel.append(msg);
        if (!isAdmin()) { msg.textContent='Physical dimensions not configured. Ask an administrator before storing goods.'; return; }
        const button=document.createElement('button'); button.type='button'; button.textContent='Configure rack'; button.className='configure-rack'; button.disabled=!storageReady||!layoutReady; button.onclick=configureActiveRack; panel.append(button); return;
    }
    const cap = volume(rack);
    const total = document.createElement('small'); total.className='muted';
    total.textContent=cubicMetres(cap*rackLevels(rack))+' total volume · Select a level to filter goods'; panel.append(total);
    const grid = document.createElement('div'); grid.className='capacity-grid'; panel.append(grid);
    for (let level=1;level<=rackLevels(rack);level++) {
        const usage=levelUsage(rack,level,goodsList);
        const percentage=usage.used/cap*100;
        const row=document.createElement('button'); row.type='button'; row.className='capacity-row';
        row.setAttribute('aria-pressed',String(rackLevelFilter===String(level)));
        row.onclick=function() {
            filterRackLevel(rackLevelFilter===String(level)?'all':String(level));
            // Restore keyboard focus after rebuilding the level cards.
            const next=panel.querySelector('[data-volume-level="'+level+'"]');
            if(next) next.focus({preventScroll:true});
        };
        row.dataset.volumeLevel=String(level);
        const label=document.createElement('span'); label.className='capacity-level'; label.textContent='Level '+level;
        const percent=document.createElement('strong'); percent.className='capacity-percent';
        percent.textContent=usage.unknown?'Unknown':percentage>0&&percentage<0.1?'<0.1%':percentage<100&&percentage>=99.95?'>99.9%':percentage.toLocaleString('en',{maximumFractionDigits:1})+'%';
        const bar=document.createElement('span'); bar.className='capacity-track'; bar.setAttribute('aria-hidden','true');
        const fill=document.createElement('span'); fill.className='capacity-fill';
        fill.style.width=Math.min(100,percentage)+'%';
        if (usage.unknown) bar.classList.add('unknown-volume');
        else if (percentage>=100) fill.classList.add('volume-full');
        else if (percentage>=85) fill.classList.add('volume-near-full');
        bar.append(fill);
        const detail=document.createElement('small'); detail.className='capacity-detail';
        detail.textContent=cubicMetres(usage.used)+' / '+cubicMetres(cap)+(usage.unknown?' (known only)':'');
        const note=document.createElement('small'); note.className='muted';
        note.textContent=usage.unknown?usage.unknown+' goods without dimensions · remaining unknown':usage.used>=cap?'Full':usage.used===0?'Empty · '+cubicMetres(cap)+' available':cubicMetres(Math.max(0,cap-usage.used))+' available';
        row.append(label,percent,bar,detail,note); grid.append(row);
    }
    const disclaimer=document.createElement('small'); disclaimer.className='muted'; disclaimer.textContent='Volume estimate only; actual packing and weight limits are not checked.';panel.append(disclaimer);
}
// Calculate the largest quantity that can be assigned from the selected source.
function assignmentLimit(goods, rack, level, source) {
    if (!goods || !rack) return 0;
    const available=source ? allocationsFor(goods.id).find(a=>a.rackId===source.rackId && a.level===source.level)?.qty||0 : unassignedQuantity(goods);
    if (!available || (source && source.rackId===rack.id && source.level===level)) return 0;
    if (capacityError({...goods,qty:1},rack,level,goodsList)) return 0;
    const usage=levelUsage(rack,level);
    return Math.max(0,Math.min(available,Math.floor((volume(rack)-usage.used+1e-6)/volume(goods))));
}
function updateAssignmentCapacity() {
    const goods=goodsList.find(g=>g.id===get('rackGoodsSelect').value);
    const rack=warehouseLayout.racks.find(r=>r.id===activeRack), level=Number(get('rackLevel').value), qty=Number(get('rackQuantity').value);
    const hint=get('assignmentCapacity'), source=chosenSource();
    const configured=rack && hasDimensions(rack);
    const goodsConfigured=goods && hasDimensions(goods);
    get('assignmentEditGoods').hidden=!isAdmin() || retrievingGoods || !goods || goodsConfigured;
    get('assignmentEditGoods').disabled=!storageReady;
    get('assignmentConfigure').hidden=!isAdmin() || retrievingGoods || !rack || configured;
    get('assignmentConfigure').disabled=!storageReady||!layoutReady;
    const limit=assignmentLimit(goods,rack,level,source);
    get('rackMax').disabled=!limit||!storageReady||!layoutReady;
    get('rackSave').disabled=true;
    get('rackRemove').disabled=!source || source.rackId!==activeRack || !Number.isSafeInteger(qty) || qty<1 || qty>Number(get('rackQuantity').max) || !storageReady || !layoutReady;
    if (retrievingGoods) {
        get('rackMax').disabled=!source || !goods || !Number(get('rackQuantity').max);
        hint.textContent='Retrieved quantity returns to unassigned stock. Total stock does not change.';
        return;
    }
    let remaining='';
    if (configured && level>=1 && level<=rackLevels(rack)) {
        const usage=levelUsage(rack,level);
        remaining=usage.unknown?'Level '+level+': remaining capacity unknown (unmeasured goods). ':'Level '+level+' available: '+cubicMetres(Math.max(0,volume(rack)-usage.used))+'. ';
    }
    if (!configured) remaining='Rack capacity not configured. ';
    if (!goods||!rack) { hint.textContent=remaining+'Select goods to continue.'; return; }
    // Explain each missing measurement independently before checking volume.
    if (!configured || !goodsConfigured) {
        const issues=[];
        if (!configured) issues.push('Set the inside dimensions per level for '+rack.id+'.');
        if (!goodsConfigured) issues.push('Set the dimensions per '+(goods.unit || 'piece').toLowerCase()+' for '+goods.name+'.');
        hint.textContent=issues.join(' ')+(!isAdmin()?' Ask an administrator to configure missing dimensions.':'');
        return;
    }
    try {
        transferLocations(goods,source,{rackId:activeRack,level},qty);
        const usage=levelUsage(rack,level);
        hint.textContent=remaining+'Required: '+cubicMetres(volume(goods)*qty)+' · Remaining after assignment: '+cubicMetres(Math.max(0,volume(rack)-usage.used-volume(goods)*qty))+'. Max: '+limit+'.';
        get('rackSave').disabled=!storageReady||!layoutReady;
    } catch(error) { hint.textContent=remaining+error.message+(limit?' Max: '+limit+'.':''); }
}
function fillMaximumQuantity() {
    if (retrievingGoods) { get('rackQuantity').value=get('rackQuantity').max; updateAssignmentCapacity(); return; }
    const goods=goodsList.find(g=>g.id===get('rackGoodsSelect').value);
    const rack=warehouseLayout.racks.find(r=>r.id===activeRack);
    const limit=assignmentLimit(goods,rack,Number(get('rackLevel').value),chosenSource());
    if (limit) get('rackQuantity').value=limit;
    updateAssignmentCapacity();
}
function initWarehouse() {
    get('mapGoodsQuery').oninput = refreshMapGoodsChoices;
    get('mapGoodsSelect').onchange = function() { get('mapLocateButton').disabled = !this.value; };
    get('mapLocateForm').onsubmit = function(event) {
        event.preventDefault();
        locateGoodsOnMap(get('mapGoodsSelect').value);
    };
    get('mapLocateClear').onclick = clearMapLocator;
    for (const id of ['rackLevels','rackLength','rackWidth','rackHeight']) get(id).oninput=updateRackCapacityPreview;
    get('rackLevel').onchange=updateAssignmentCapacity;
    get('rackMax').onclick=fillMaximumQuantity;
    get('assignmentConfigure').onclick=configureActiveRack;
    get('assignmentEditGoods').onclick=function() {
        const goods=goodsList.find(g=>g.id===get('rackGoodsSelect').value);
        if (!goods || !storageReady) return;
        openForm(goods);
        get('goodsLength').focus();
    };
    get('rackCardView').onclick = function() { rackView = 'cards'; refreshRack(); };
    get('rackRowView').onclick = function() { rackView = 'rows'; refreshRack(); };
    get('rackAdd').onclick = () => openRackAssignment();
    get('rackRetrieve').onclick = () => openRackAssignment(true);
    get('rackCancel').onclick = closeRackAssignment;
    get('rackGoodsSearch').oninput = refreshRackChoices;
    get('rackLocationFilter').onchange = refreshRackChoices;
    get('rackGoodsSearch').onkeydown = function(event) {
        if (event.key === 'Enter') event.preventDefault();
    };
    get('rackGoodsSelect').onchange = updateRackChoice;
    get('rackSource').onchange = updateSource;
    get('rackQuantity').oninput = updateAssignmentCapacity;
    get('rackAssignForm').onsubmit = function(event) { event.preventDefault(); saveRackAssignment(retrievingGoods); };
    get('rackRemove').onclick = function() { saveRackAssignment(true); };
    get('rackTableView').onclick = function() { rackView = 'table'; refreshRack(); };
    get('rackClear').onclick = function() { activeRack = ''; rackLevelFilter = 'all'; refreshRack(); };
    get('rackLevelFilter').onchange = function() { filterRackLevel(this.value); };
    document.addEventListener('keydown', function(event) { if (event.key === 'Escape') cancelDrag(); });
    get('zoomIn').onclick = function() { zoomMap(0.2); };
    get('zoomOut').onclick = function() { zoomMap(-0.2); };
    get('showGrid').onchange = function() { get('warehouseMap').classList.toggle('no-grid', !this.checked); };
    get('editLayout').onclick = toggleLayoutEdit;
    get('undoLayout').onclick = () => changeLayoutHistory(true);
    get('redoLayout').onclick = () => changeLayoutHistory(false);
    document.addEventListener('keydown', function(event) {
        if (!layoutEditing || currentPage !== 'planning' || !get('overlay').hidden || event.altKey || !(event.ctrlKey || event.metaKey)) return;
        // Do not override the browser's native text-field undo.
        if (event.target.closest('input, textarea, select, [contenteditable]')) return;
        const key = event.key.toLowerCase();
        if (key === 'z' || key === 'y') {
            event.preventDefault();
            changeLayoutHistory(key === 'z' && !event.shiftKey);
        }
    });
    get('warehouseSizeButton').onclick=openWarehouseSize;
    get('warehouseSizeCancel').onclick=closeWarehouseSize;
    get('warehouseSizeForm').onsubmit=applyWarehouseSize;
    for (const id of ['warehouseWidth','warehouseLength','warehouseCell']) get(id).oninput=updateWarehouseSizePreview;
    for (const id of ['objectWidth','objectHeight']) get(id).oninput=updateObjectFootprint;
    get('addZone').onclick = () => addLayoutObject('zone');
    get('addRack').onclick = () => addLayoutObject('rack');
    get('deleteObject').onclick = deleteLayoutObject;
    get('layoutProperties').onsubmit = resizeLayoutObject;
    const map = get('warehouseMap');
    map.onpointerdown = beginDrag;
    map.onpointermove = moveDrag;
    map.onpointerup = finishDrag;
    map.onpointercancel = cancelDrag;
    map.onlostpointercapture = cancelDrag;
    zoomMap(0);
    renderLayout();
}
