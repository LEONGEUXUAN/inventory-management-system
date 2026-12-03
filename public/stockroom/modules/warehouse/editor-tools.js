// Editing conveniences. Locks and multi-selection are local to this editing session.
const plannerLocks = new Set(), plannerSelection = new Map();
const selectionKey = s => s.kind + ':' + s.id;

function lockedObject(selection, layout = warehouseLayout) {
    if (!selection)
        return false;
    const o = objectIn(layout, selection);
    return plannerLocks.has(selectionKey(selection)) || (selection.kind === 'rack' && o && plannerLocks.has('zone:' + o.zoneId));
}

function lockedGeometry(selection) {
    return lockedObject(selection) || selection?.kind === 'zone' && warehouseLayout.racks.some(r => r.zoneId === selection.id && plannerLocks.has('rack:' + r.id));
}

function resetEditorTools() {
    closeResizePanel();
    plannerLocks.clear();
    plannerSelection.clear();
    closePlannerContext();
}

function selectMultiple(kind, id) {
    const s = { kind, id }, k = selectionKey(s);
    if (selectedObject && !plannerSelection.size)
        plannerSelection.set(selectionKey(selectedObject), selectedObject);
    if (plannerSelection.has(k))
        plannerSelection.delete(k);
    else
        plannerSelection.set(k, s);
    selectedObject = Array.from(plannerSelection.values()).at(-1) || null;
    updateProperties();
    paintEditorSelection();
}

function paintEditorSelection() {
    for (const [k, s] of plannerSelection)
        if (!objectIn(warehouseLayout, s))
            plannerSelection.delete(k);
    const map = get('warehouseMap');
    for (const el of map.querySelectorAll('.layout-object')) {
        const s = { kind: el.dataset.kind, id: el.dataset.id };
        el.classList.toggle('selected-object', layoutEditing && selectedObject?.kind === s.kind && selectedObject?.id === s.id);
        el.classList.toggle('position-locked', layoutEditing && lockedGeometry(s));
        el.classList.toggle('multi-selected', layoutEditing && plannerSelection.size > 1 && plannerSelection.has(selectionKey(s)));
    }
    updateEditorTools();
}

function updateEditorTools() {
    const active = layoutEditing && !warehouseWritePending && !!objectIn(warehouseLayout, selectedObject);
    const single = active && plannerSelection.size <= 1;
    const locked = single && lockedGeometry(selectedObject);
    get('duplicateObject').disabled = !single;
    get('rotateObject').disabled = !single || locked || selectedObject.kind === 'zone' && warehouseLayout.racks.some(r => r.zoneId === selectedObject.id);
    get('lockObject').disabled = !single;
    const unlock = single && plannerLocks.has(selectionKey(selectedObject));
    setWarehouseTool(get('lockObject'), unlock ? 'unlock' : 'lock', unlock ? 'Unlock position' : 'Lock position');
    get('alignObjects').disabled = !active || plannerSelection.size < 2 || Array.from(plannerSelection.values()).some(s => s.kind === 'zone' || lockedGeometry(s));
    if (plannerSelection.size > 1) {
        get('ribbonSelection').textContent = plannerSelection.size + ' objects selected';
        get('layoutProperties').hidden = true;
        get('deleteObject').disabled = true;
    } else if (locked)
        get('deleteObject').disabled = true;
}

function toggleObjectLock() {
    if (!layoutEditing || warehouseWritePending || !selectedObject || plannerSelection.size > 1)
        return;
    const k = selectionKey(selectedObject);
    if (plannerLocks.has(k))
        plannerLocks.delete(k);
    else
        plannerLocks.add(k);
    paintEditorSelection();
    updateProperties();
}

function closePlannerContext() {
    get('plannerContextMenu').hidden = true;
}

async function duplicateObject() {
    if (!layoutEditing || warehouseWritePending || !selectedObject || plannerSelection.size > 1)
        return;
    const s = { ...selectedObject }, source = objectIn(warehouseLayout, s);
    if (!source)
        return;
    const next = copyLayout(), list = next[s.kind === 'zone' ? 'zones' : s.kind === 'area' ? 'areas' : 'racks'];
    const copy = { ...source };
    if (s.kind === 'zone') {
        copy.id = 'Z' + next.nextZone++;
        const base = 'Zone ' + copy.id.slice(1) + ' copy';
        copy.name = base;
        let suffix = 2;
        while (next.zones.some(z => z.name.toLowerCase() === copy.name.toLowerCase()))
            copy.name = base + ' ' + suffix++;
    } else if (s.kind === 'rack') {
        copy.id = 'R' + String(next.nextRack++).padStart(2, '0');
    } else {
        let n = 1;
        while (list.some(a => a.id === 'A' + n))
            n++;
        copy.id = 'A' + n;
        copy.name = (source.name.slice(0, 95) + ' copy');
    }
    // Duplicates never copy stock assignments. Zone duplicates are empty.
    if (s.kind === 'rack' && typeof StockroomPlanner.syncFootprint === 'function' && Number.isFinite(copy.lengthCm))
        StockroomPlanner.syncFootprint(copy, next.mapSettings?.cellMetres || .5);
    const region = s.kind === 'rack' ? storageZone(source, next) : { x: 0, y: 0, w: MAP_WIDTH, h: MAP_HEIGHT };
    if (!region)
        return;
    const startY = region.y + (s.kind === 'rack' ? CELL_SIZE : 0);
    list.push(copy);
    for (let y = Math.ceil(startY / CELL_SIZE) * CELL_SIZE; y + copy.h <= region.y + region.h; y += CELL_SIZE)
        for (let x = Math.ceil(region.x / CELL_SIZE) * CELL_SIZE; x + copy.w <= region.x + region.w; x += CELL_SIZE) {
            if (x === source.x && y === source.y)
                continue;
            copy.x = x;
            copy.y = y;
            if (s.kind === 'area' && list.some(a => a !== copy && overlap(a, copy)))
                continue;
            if (validLayout(next)) {
                if (await commitLayout(next, 'Empty object duplicated.'))
                    selectObject(s.kind, copy.id);
                return;
            }
        }
    layoutMessage('No compatible free space for a duplicate.');
}

async function rotateObject() {
    if (!layoutEditing || warehouseWritePending || !selectedObject || plannerSelection.size > 1 || lockedGeometry(selectedObject))
        return;
    const next = copyLayout(), o = objectIn(next, selectedObject);
    if (!o)
        return;
    if (selectedObject.kind === 'zone' && next.racks.some(r => r.zoneId === o.id)) {
        layoutMessage('Rotate empty zones only.');
        return;
    }
    if (selectedObject.kind === 'rack')
        StockroomPlanner.rotateFootprint(o);
    else
        [o.w, o.h] = [o.h, o.w];
    if (selectedObject.kind === 'area')
        StockroomPlanner.snapDoor(o, { w: MAP_WIDTH, h: MAP_HEIGHT });
    await commitLayout(next, 'Object rotated 90°.');
}

async function alignSelectedObjects(axis) {
    if (!axis || !layoutEditing || warehouseWritePending || plannerSelection.size < 2)
        return;
    const selections = Array.from(plannerSelection.values());
    if (selections.some(s => s.kind === 'zone' || lockedGeometry(s)))
        return;
    const next = copyLayout(), objects = selections.map(s => objectIn(next, s));
    if (objects.some(o => !o))
        return;
    const target = objects[0];
    for (const o of objects.slice(1)) {
        if (axis === 'left')
            o.x = target.x;
        if (axis === 'right')
            o.x = target.x + target.w - o.w;
        if (axis === 'top')
            o.y = target.y;
        if (axis === 'bottom')
            o.y = target.y + target.h - o.h;
        if (axis === 'centerX')
            o.x = Math.round(target.x + (target.w - o.w) / 2);
        if (axis === 'centerY')
            o.y = Math.round(target.y + (target.h - o.h) / 2);
    }
    await commitLayout(next, 'Objects aligned.');
}

function initEditorTools() {
    get('duplicateObject').onclick = duplicateObject;
    get('rotateObject').onclick = rotateObject;
    get('lockObject').onclick = toggleObjectLock;
    get('alignObjects').onchange = function() {
        const v = this.value;
        this.value = '';
        alignSelectedObjects(v);
    };
    const map = get('warehouseMap'), menu = get('plannerContextMenu');
    map.addEventListener('contextmenu', e => {
        const el = e.target.closest('.layout-object');
        if (!layoutEditing || warehouseWritePending || !el)
            return;
        e.preventDefault();
        selectObject(el.dataset.kind, el.dataset.id);
        const item = objectIn(warehouseLayout, selectedObject);
        get('plannerContextTitle').textContent = (item?.name || item?.id || el.dataset.id) + ' · ' + (el.dataset.kind === 'rack' ? (isFloor(item) ? 'Floor' : 'Rack') : el.dataset.kind === 'zone' ? 'Zone' : 'Area');
        for (const b of menu.querySelectorAll('button')) {
            const id = {
                duplicate: 'duplicateObject',
                rotate: 'rotateObject',
                lock: 'lockObject',
                delete: 'deleteObject'
            }[b.dataset.editorAction];
            b.hidden = b.dataset.editorAction === 'resize' && el.dataset.kind !== 'rack';
            b.disabled = b.dataset.editorAction === 'resize' ? !canOpenResize() : id ? get(id).disabled : false;
            if (b.dataset.editorAction === 'lock') {
                const unlock = plannerLocks.has(selectionKey(selectedObject));
                setWarehouseTool(b, unlock ? 'unlock' : 'lock', unlock ? 'Unlock position' : 'Lock position');
            }
        }
        menu.hidden = false;
        menu.style.left = Math.max(4, Math.min(e.clientX, window.innerWidth - menu.offsetWidth - 4)) + 'px';
        menu.style.top = Math.max(4, Math.min(e.clientY, window.innerHeight - menu.offsetHeight - 4)) + 'px';
    });
    menu.onclick = e => {
        const b = e.target.closest('button');
        if (!b || b.disabled)
            return;
        closePlannerContext();
        const action = b.dataset.editorAction;
        if (action === 'properties')
            setRibbonTab('properties');
        if (action === 'resize')
            openResizePanel();
        if (action === 'duplicate')
            duplicateObject();
        if (action === 'rotate')
            rotateObject();
        if (action === 'lock')
            toggleObjectLock();
        if (action === 'delete')
            deleteLayoutObject();
    };
    document.addEventListener('pointerdown', e => {
        if (!menu.contains(e.target))
            closePlannerContext();
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape')
            closePlannerContext();
    });
    window.addEventListener('resize', closePlannerContext);
}
