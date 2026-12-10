// A resize draft is isolated from warehouseLayout until Apply succeeds.
// Only Rack/Floor use this panel; zones and functional areas keep their existing editor.
let resizeDraft = null;

function canOpenResize(selection = selectedObject) {
    return layoutEditing && !warehouseWritePending && storageReady && isAdmin() &&
        selection?.kind === 'rack' && plannerSelection.size <= 1 &&
        !!objectIn(warehouseLayout, selection) && !lockedGeometry(selection);
}

function resizeElement(selection) {
    return [...get('warehouseMap').querySelectorAll('.layout-rack')].find(el => el.dataset.id === selection.id);
}
const validResizeCm = n => Number.isFinite(n) && n >= .1 && n <= 100000;

function resizeCm(value) {
    if (value === '' || value == null)
        return null;
    const cm = Number((Number(value) * 100).toFixed(8));
    return validResizeCm(cm) ? cm : null;
}

function resizeInitialItem(original, scale) {
    // Map-derived dimensions are draft suggestions only; never invent height.
    const next = {
        ...original,
        lengthCm: validResizeCm(original.lengthCm) ? original.lengthCm : StockroomPlanner.cmFromUnits(original.w, scale),
        widthCm: validResizeCm(original.widthCm) ? original.widthCm : StockroomPlanner.cmFromUnits(original.h, scale),
        heightCm: validResizeCm(original.heightCm) ? original.heightCm : null
    };
    next.w = StockroomPlanner.unitsFromCm(next.lengthCm, scale);
    next.h = StockroomPlanner.unitsFromCm(next.widthCm, scale);
    return next;
}

function resizeFromInput(base, length, width, scale) {
    const lengthCm = resizeCm(length), widthCm = resizeCm(width);
    if (lengthCm === null || widthCm === null)
        return null;
    return {
        ...base,
        lengthCm,
        widthCm,
        w: StockroomPlanner.unitsFromCm(lengthCm, scale),
        h: StockroomPlanner.unitsFromCm(widthCm, scale)
    };
}

function resizeFromPointer(base, direction, delta, scale, snap) {
    const next = { ...base };
    const round = n => Math.max(1, Math.round(n / snap) * snap);
    const east = direction.includes('e'), west = direction.includes('w'), north = direction.includes('n'), south = direction.includes('s');
    if ((east || west) && delta.x !== 0)
        next.w = round(base.w + (west ? -delta.x : delta.x));
    if ((north || south) && delta.y !== 0)
        next.h = round(base.h + (north ? -delta.y : delta.y));
    if (west)
        next.x = base.x + base.w - next.w;
    if (north)
        next.y = base.y + base.h - next.h;
    if (next.w !== base.w)
        next.lengthCm = StockroomPlanner.cmFromUnits(next.w, scale);
    if (next.h !== base.h)
        next.widthCm = StockroomPlanner.cmFromUnits(next.h, scale);
    return next;
}

function resizeOccupancyError(before, next) {
    const previous = [before.lengthCm, before.widthCm, before.heightCm].sort((a, b) => a - b);
    const proposed = [next.lengthCm, next.widthCm, next.heightCm].sort((a, b) => a - b);
    const shrinking = hasDimensions(before) && proposed.some((n, i) => n < previous[i]);
    for (const a of goodsLocations.filter(a => a.rackId === next.id)) {
        const g = goodsList.find(g => g.id === a.goodsId);
        if (!g || !hasDimensions(g)) {
            if (shrinking)
                return 'Cannot shrink: stored goods dimensions are unknown.';
            continue;
        }
        if (!fitsRack(g, next))
            return g.name + ' does not fit the new dimensions.';
    }
    for (let level = 1; level <= rackLevels(next); level++) {
        if (levelUsage(next, level).used > volume(next) + 1e-6)
            return 'Insufficient volume at ' + levelLabel(next, level) + '.';
    }
    return '';
}

function resizeProposal(draft) {
    const next = copyLayout();
    Object.assign(objectIn(next, draft.selection), draft.item);
    return next;
}

function resizeError(draft) {
    if (!canOpenResize(draft.selection) || warehouseLayout.version !== draft.version || selectedWarehouseId !== draft.warehouseId)
        return 'Layout changed. Close and reopen Resize.';
    if (!draft.inputValid)
        return 'Enter valid length and width in metres.';
    if (!validResizeCm(draft.item.heightCm))
        return 'Enter the usable height to calculate capacity.';
    if (!hasDimensions(draft.item))
        return 'Enter valid physical dimensions.';
    const next = resizeProposal(draft);
    if (!validLayout(next))
        return 'Invalid layout: check zone boundaries, paths and nearby storage.';
    return resizeOccupancyError(draft.original, draft.item) || classificationError(next);
}

function resizeViewport() {
    const bounds = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    // The embedded Warehouse iframe grows with its contents; clamp to the
    // actually visible part of the parent page, not the entire iframe height.
    try {
        const frame = window.frameElement;
        if (frame) {
            const r = frame.getBoundingClientRect();
            bounds.left = Math.max(0, -r.left);
            bounds.top = Math.max(0, -r.top);
            bounds.right = Math.min(bounds.right, window.parent.innerWidth - r.left);
            bounds.bottom = Math.min(bounds.bottom, window.parent.innerHeight - r.top);
        }
    } catch (e) { /* standalone or inaccessible parent */ }
    return bounds;
}

function placeResizePanel(left, top) {
    const p = get('resizePanel'), v = resizeViewport();
    p.style.maxHeight = Math.max(80, v.bottom - v.top - 8) + 'px';
    p.style.left = Math.max(v.left + 4, Math.min(left, v.right - p.offsetWidth - 4)) + 'px';
    p.style.top = Math.max(v.top + 4, Math.min(top, v.bottom - p.offsetHeight - 4)) + 'px';
}

function updateResizePreview(updateInputs = true) {
    if (!resizeDraft)
        return;
    const d = resizeDraft, el = resizeElement(d.selection), r = d.item;
    const error = resizeError(d);
    if (updateInputs) {
        get('resizeLength').value = r.lengthCm / 100;
        get('resizeWidth').value = r.widthCm / 100;
    }
    const planar = d.inputValid && validResizeCm(r.lengthCm) && validResizeCm(r.widthCm);
    const measured = planar && hasDimensions(r);
    get('resizeArea').textContent = planar ? (r.lengthCm * r.widthCm / 10000).toLocaleString('en', { maximumFractionDigits: 6 }) + ' m²' : '—';
    get('resizeVolume').textContent = measured ? cubicMetres(volume(r)) : 'Not configured';
    get('resizeTotal').textContent = measured ? cubicMetres(volume(r) * rackLevels(r)) : 'Not configured';
    const change = measured && hasDimensions(d.original) ? (volume(r) / volume(d.original) - 1) * 100 : null;
    get('resizeChange').textContent = change !== null ? (change > 0 ? '+' : '') + change.toFixed(1) + '%' : '—';
    get('resizeChange').classList.toggle('resize-negative', change < 0);
    get('resizeWarning').textContent = error;
    get('resizeWarning').hidden = !error;
    get('resizeApply').disabled = !!error || !!d.pointer;
    if (el) {
        positionObject(el, r);
        el.classList.toggle('invalid-object', !!error);
        el.classList.add('resize-active');
        const lengthLabel = el.querySelector('.resize-length-label'), widthLabel = el.querySelector('.resize-width-label');
        if (lengthLabel)
            lengthLabel.textContent = (r.lengthCm / 100).toLocaleString('en', { maximumFractionDigits: 6 }) + ' m';
        if (widthLabel)
            widthLabel.textContent = (r.widthCm / 100).toLocaleString('en', { maximumFractionDigits: 6 }) + ' m';
    }
}

function openResizePanel() {
    if (!canOpenResize())
        return;
    closeResizePanel();
    const original = objectIn(warehouseLayout, selectedObject);
    // Keep the map visible even when the previous Resize attempt opened Properties.
    if (ribbonTab === 'properties' || ribbonTab === 'classification')
        setRibbonTab('layout');
    layoutMessage('');
    const selection = { ...selectedObject }, el = resizeElement(selection);
    if (!el)
        return;
    const scale = mapSettings(warehouseLayout).cellMetres;
    resizeDraft = {
        selection,
        original: { ...original },
        item: resizeInitialItem(original, scale),
        scale,
        version: warehouseLayout.version,
        warehouseId: selectedWarehouseId,
        inputValid: true,
        pointer: null
    };
    const ghost = document.createElement('div');
    ghost.className = 'resize-original-outline';
    ghost.setAttribute('aria-hidden', 'true');
    get('warehouseMap').appendChild(ghost);
    positionObject(ghost, original);
    resizeDraft.ghost = ghost;
    addResizeHandles(el);
    for (const axis of ['length', 'width']) {
        const label = document.createElement('span');
        label.className = 'resize-dimension-label resize-' + axis + '-label';
        label.setAttribute('aria-hidden', 'true');
        el.appendChild(label);
    }
    get('resizeTitle').textContent = 'Resize ' + original.id;
    get('resizeLegacy').hidden = StockroomPlanner.footprintMatches(original, scale);
    get('resizeUnconfigured').hidden = hasDimensions(original);
    get('resizeHeightLabel').textContent = isFloor(original) ? 'Max stack height (m)' : 'Height / level (m)';
    get('resizeHeight').value = resizeDraft.item.heightCm === null ? '' : resizeDraft.item.heightCm / 100;
    get('resizeLevels').textContent = String(rackLevels(original));
    get('resizePanel').hidden = false;
    updateResizePreview();
    const rect = el.getBoundingClientRect(), p = get('resizePanel');
    placeResizePanel(rect.right + p.offsetWidth + 16 < resizeViewport().right ? rect.right + 12 : rect.left - p.offsetWidth - 12, rect.top);
    get(resizeDraft.item.heightCm === null ? 'resizeHeight' : 'resizeLength').focus({ preventScroll: true });
}

function closeResizePanel() {
    const d = resizeDraft;
    if (!d)
        return;
    resizeDraft = null;
    const el = resizeElement(d.selection), map = get('warehouseMap');
    if (d.pointer && map.hasPointerCapture(d.pointer.id))
        map.releasePointerCapture(d.pointer.id);
    d.ghost?.remove();
    if (el) {
        const current = objectIn(warehouseLayout, d.selection);
        if (current)
            positionObject(el, current);
        el.classList.remove('resize-active', 'invalid-object');
        el.querySelectorAll('.resize-handle,.resize-dimension-label').forEach(h => h.remove());
    }
    get('resizePanel').hidden = true;
}

async function applyResizePanel(event) {
    event.preventDefault();
    const d = resizeDraft;
    if (!d || d.pointer)
        return;
    const error = resizeError(d);
    if (error) {
        updateResizePreview(false);
        return;
    }
    const proposal = resizeProposal(d);
    closeResizePanel();
    await commitLayout(proposal, 'Storage dimensions updated.');
}

function initResizePanel() {
    const p = get('resizePanel'), map = get('warehouseMap'), header = get('resizeHeader');
    p.onsubmit = applyResizePanel;
    get('resizeCancel').onclick = closeResizePanel;
    get('resizeClose').onclick = closeResizePanel;
    for (const id of ['resizeLength', 'resizeWidth', 'resizeHeight'])
        get(id).oninput = () => {
            if (!resizeDraft || resizeDraft.pointer)
                return;
            const d = resizeDraft, next = resizeFromInput(d.item, get('resizeLength').value, get('resizeWidth').value, d.scale);
            d.inputValid = !!next;
            if (next)
                d.item = next;
            d.item.heightCm = resizeCm(get('resizeHeight').value);
            updateResizePreview(false);
        };
    // Capture only explicit Resize handles; ordinary map movement remains unchanged.
    map.addEventListener('pointerdown', e => {
        if (!resizeDraft || e.button !== 0)
            return;
        const d = resizeDraft, el = e.target.closest('.layout-rack');
        if (el?.dataset.id !== d.selection.id)
            return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const handle = e.target.closest('.resize-handle');
        if (!handle || d.pointer || !d.inputValid)
            return;
        const scroll = map.parentElement;
        d.pointer = {
            id: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            scrollX: scroll.scrollLeft,
            scrollY: scroll.scrollTop,
            zoom: mapZoom,
            base: { ...d.item },
            direction: handle.dataset.resize
        };
        map.setPointerCapture(e.pointerId);
        updateResizePreview();
    }, true);
    map.addEventListener('pointermove', e => {
        const d = resizeDraft;
        if (!d?.pointer || d.pointer.id !== e.pointerId)
            return;
        e.stopImmediatePropagation();
        d.item = resizeFromPointer(d.pointer.base, d.pointer.direction, dragDelta(e, d.pointer), d.scale, get('snapGrid').checked ? CELL_SIZE : 1);
        d.inputValid = true;
        updateResizePreview();
    }, true);
    const end = (e, cancel = false) => {
        const d = resizeDraft;
        if (!d?.pointer || d.pointer.id !== e.pointerId)
            return;
        e.stopImmediatePropagation();
        const previous = d.pointer;
        d.pointer = null;
        if (map.hasPointerCapture(e.pointerId))
            map.releasePointerCapture(e.pointerId);
        if (cancel)
            d.item = previous.base;
        updateResizePreview();
    };
    map.addEventListener('pointerup', e => end(e), true);
    map.addEventListener('pointercancel', e => end(e, true), true);
    map.addEventListener('lostpointercapture', e => end(e, true), true);
    // Clicking another object or tool cancels unapplied changes.
    document.addEventListener('pointerdown', e => {
        if (!resizeDraft || p.contains(e.target))
            return;
        if (e.button === 0 && e.target.closest('.layout-rack')?.dataset.id === resizeDraft.selection.id)
            return;
        closeResizePanel();
    }, true);
    document.addEventListener('keydown', e => {
        if (!resizeDraft)
            return;
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeResizePanel();
        }
        else if (!p.contains(e.target) && (e.ctrlKey || e.metaKey))
            closeResizePanel();
    }, true);
    // The title bar is draggable, but the close button and inputs stay normal controls.
    let panelDrag = null;
    header.addEventListener('pointerdown', e => {
        if (e.button !== 0 || e.target.closest('button'))
            return;
        const r = p.getBoundingClientRect();
        panelDrag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
        header.setPointerCapture(e.pointerId);
        e.preventDefault();
    });
    header.addEventListener('pointermove', e => {
        if (panelDrag?.id === e.pointerId)
            placeResizePanel(e.clientX - panelDrag.dx, e.clientY - panelDrag.dy);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
        header.addEventListener(type, () => {
            panelDrag = null;
        });
    window.addEventListener('resize', () => {
        if (resizeDraft) {
            const r = p.getBoundingClientRect();
            placeResizePanel(r.left, r.top);
        }
    });
}
