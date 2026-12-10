// Goods module: registration, inventory, editing and image upload.
const DEFAULT_IMAGE = 'images/default.svg';
let selectedID = null;
let editing = false;
let selectedImage = '';
let imageReading = false;
let imageVersion = 0;
let goodsView = "cards";

// Stock availability is calculated from total stock, not a rack's partial quantity.
// Inventory availability and stock alerts
function stockAvailability(goods) {
    const total = goodsList.find(item => item.id === goods.id);
    const item = total || goods;
    if (item.qty === 0)
        return 'Out of stock';
    if (Number.isSafeInteger(item.lowStockThreshold) && item.qty <= item.lowStockThreshold)
        return 'Low stock';
    return 'In stock';
}

function goodsStatusText(goods) {
    const stock = stockAvailability(goods);
    if (stock === 'In stock')
        return goods.status;
    return goods.status === 'Normal' ? stock : goods.status + ' · ' + stock;
}

function stockAttention(goods) {
    return goods.status !== 'Normal' || stockAvailability(goods) !== 'In stock';
}

function matchesStatus(goods, filter) {
    if (filter === 'all')
        return true;
    if (filter === 'Low stock' || filter === 'Out of stock')
        return stockAvailability(goods) === filter;
    if (filter === 'Normal')
        return !stockAttention(goods);
    return goods.status === filter;
}

function normalizeGoodsName(name) {
    return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function duplicateGoods(name, category, excludeID) {
    return goodsList.find(item => item.id !== excludeID && item.category === category && normalizeGoodsName(item.name) === normalizeGoodsName(name));
}

function updateStockPreview() {
    const raw = get('lowStockThreshold').value;
    const qty = Number(get('quantity').value);
    const threshold = raw === '' ? null : Number(raw);
    let text = 'In stock';
    if (get('quantity').value === '')
        text = 'Enter quantity to check stock availability.';
    else if (qty === 0)
        text = 'Out of stock';
    else if (threshold !== null && qty <= threshold)
        text = 'Low stock';
    get('stockPreview').textContent = text;
}

// 2. Display, search and stock totals
// Inventory statistics and list rendering
function updateStatistics() {
    let total = 0;
    let attention = 0;
    for (const goods of goodsList) {
        total += goods.qty;
        if (stockAttention(goods))
            attention++;
    }
    get('types').textContent = goodsList.length;
    get('units').textContent = total;
    get('attention').textContent = attention;
    get('unassignedCount').textContent = goodsList.filter(g => unassignedQuantity(g) > 0).length;
    get('unassignedMetric').setAttribute('aria-pressed', String(get('assignmentFilter').value === 'unassigned'));
}

function displayGoods() {
    const search = get('search').value.trim().toLowerCase();
    const filter = get('filter').value;
    const assignment = get('assignmentFilter').value;
    const container = get('goodsList');
    container.innerHTML = '';
    const tableBody = get('inventoryTableBody');
    tableBody.replaceChildren();
    container.hidden = goodsView === 'table';
    get('inventoryTableWrap').hidden = goodsView !== 'table';
    const sorted = goodsList.slice();
    sorted.sort(function(a, b) {
        return a.name.localeCompare(b.name);
    });
    let count = 0;
    for (const goods of sorted) {
        const keywords = (goods.name + ' ' + goods.id + ' ' + locationText(goods)).toLowerCase();
        if (!keywords.includes(search))
            continue;
        if (!matchesStatus(goods, filter))
            continue;
        const warehouseFilter = get('goodsWarehouseFilter').value;
        if (warehouseFilter !== 'all' && !allocationsFor(goods.id).some(a => String(a.warehouseId) === warehouseFilter))
            continue;
        if (assignment === 'unassigned' && unassignedQuantity(goods) <= 0)
            continue;
        if (goodsView === 'table')
            tableBody.appendChild(createGoodsRow(goods, false));
        else
            container.appendChild(createCard(goods));
        count++;
    }
    get('count').textContent = count + ' goods found · quantities are company-wide';
    if (count === 0) {
        container.textContent = 'No goods found.';
        if (goodsView === 'table') {
            const row = tableBody.insertRow();
            const cell = row.insertCell();
            cell.colSpan = isAdmin() ? 7 : 6;
            cell.textContent = 'No goods found.';
        }
    }
    updateStatistics();
}

// A read-only shortcut from the inventory to the existing warehouse locator.
function hasGoodsLocation(id) {
    return storageReady && allocationsFor(id).some(a => warehouses.some(w => w.id === a.warehouseId));
}

function openGoodsLocation(id) {
    if (!hasGoodsLocation(id)) {
        showToast('No active storage location assigned.');
        return;
    }
    if (currentPage === 'inventory' && window.parent !== window) {
        window.parent.postMessage({
            type: 'ims-module-navigation',
            route: 'warehouse',
            locateGoodsId: id
        }, window.location.origin);
    } else {
        locateGoodsOnMap(id);
    }
}

function createLocationShortcut(goods) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'goods-location-shortcut';
    button.innerHTML = '<svg class="ico" aria-hidden="true"><use href="/stockroom/assets/icons.svg?v=2#locate"></use></svg><span></span>';
    const available = hasGoodsLocation(goods.id);
    button.disabled = !available;
    button.querySelector('span').textContent = available ? 'Locate' : 'Not assigned';
    button.setAttribute('aria-label', available ? 'Locate ' + goods.name + ' on warehouse map' : 'No active storage location for ' + goods.name);
    button.title = available ? 'Open warehouse map' : 'No active storage location assigned';
    button.onclick = function() {
        openGoodsLocation(goods.id);
    };
    return button;
}

function createCard(goods, inRack = false) {
    const card = document.createElement('button');
    card.className = 'good';
    // The markup is fixed. User input is inserted with textContent, not innerHTML.
    card.innerHTML = '<div class="photo"><img alt=""><span class="sku"></span></div>' +
        '<div class="good-body"><b class="good-name"></b><span class="muted location"></span>' +
        '<div class="good-foot"><span><strong class="quantity"></strong> <small class="muted">units</small></span><span class="status"></span></div></div>';
    const image = card.querySelector('img');
    image.src = goods.image || DEFAULT_IMAGE;
    if (!goods.image)
        image.className = 'default';
    card.querySelector('.sku').textContent = goods.id;
    card.querySelector('.good-name').textContent = goods.name;
    card.querySelector('.location').textContent = locationSummary(goods);
    if (!goods.rack && unassignedQuantity(goods) > 0)
        card.querySelector('.location').classList.add('unassigned');
    card.querySelector('.quantity').textContent = goods.qty;
    card.querySelector('.good-foot small').textContent = unitText(goods);
    const status = card.querySelector('.status');
    status.textContent = '● ' + goodsStatusText(goods);
    if (stockAvailability(goods) !== 'In stock')
        status.classList.add('low');
    else if (goods.status !== 'Normal')
        status.classList.add('warning');
    card.onclick = function() {
        viewDetails(goods.id);
    };
    if (inRack)
        return card;
    // Keep the shortcut separate from the detail button (no nested buttons).
    const entry = document.createElement('div');
    entry.className = 'goods-card-entry';
    entry.append(card, createLocationShortcut(goods));
    return entry;
}

// Shared table row for Inventory and Rack contents.
function createGoodsRow(goods, inRack) {
    const row = document.createElement('tr');
    const values = [goods.id, goods.name, goods.category, inRack ? goods.level : locationText(goods), goods.qty + ' ' + unitText(goods), goodsStatusText(goods)];
    for (let i = 0; i < values.length; i++) {
        const cell = row.insertCell();
        if (i === 1) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'rack-name';
            button.textContent = goods.name;
            button.onclick = function() {
                viewDetails(goods.id);
            };
            cell.appendChild(button);
        } else if (i === 3 && !inRack) {
            const location = document.createElement('div');
            location.className = 'goods-location-cell';
            const label = document.createElement('span');
            label.textContent = values[i];
            location.append(label, createLocationShortcut(goods));
            cell.appendChild(location);
        } else
            cell.textContent = values[i];
        if (i === 4)
            cell.className = 'rack-number';
        if (i === 5) {
            cell.className = 'status';
            if (stockAvailability(goods) !== 'In stock')
                cell.classList.add('low');
            else if (goods.status !== 'Normal')
                cell.classList.add('warning');
        }
    }
    if (!isAdmin())
        return row;
    const action = row.insertCell();
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'table-edit';
    edit.textContent = 'Edit';
    edit.disabled = !storageReady;
    edit.onclick = function() {
        openForm(goodsList.find(g => g.id === goods.id));
    };
    action.appendChild(edit);
    return row;
}

// 3. Open and close the Add / Edit form
// Goods form and image upload
function openForm(goods) {
    if (!requireAdmin())
        return;
    if (!storageReady) {
        showToast('Database is unavailable. Refresh first.');
        return;
    }
    imageVersion++;
    imageReading = false;
    get('goodsForm').reset();
    clearGoodsFieldErrors();
    get('formError').textContent = '';
    get('saveButton').disabled = false;
    editing = Boolean(goods);
    selectedID = editing ? goods.id : null;
    selectedImage = editing ? goods.image : '';
    get('drawerTitle').textContent = editing ? 'Edit goods' : 'Add new goods';
    get('saveButton').textContent = editing ? 'Save changes' : 'Add goods';
    get('goodsID').value = editing ? goods.id : 'Assigned on save';
    const supplierSelect = get('goodsSupplier');
    const previousSupplier = goods?.supplierId || '';
    supplierSelect.replaceChildren(new Option('No supplier assigned', ''));
    if (previousSupplier) supplierSelect.add(new Option(previousSupplier, previousSupplier));
    supplierSelect.value = previousSupplier;
    supplierSelect.disabled = true;
    get('goodsSupplierNote').textContent = 'Loading suppliers…';
    fetch('/api/suppliers', {cache:'no-store'}).then(r => {if(!r.ok) throw Error('Supplier list unavailable'); return r.json();}).then(result => {
        if (get('goodsID').value !== (goods?.id || 'Assigned on save')) return;
        supplierSelect.replaceChildren(new Option('No supplier assigned', ''));
        for (const supplier of result.data || []) {
            if (supplier.status === 'Active' || supplier.id === previousSupplier) supplierSelect.add(new Option(supplier.id + ' · ' + (supplier.name || supplier.supplierName || supplier.id), supplier.id));
        }
        if (previousSupplier && !Array.from(supplierSelect.options).some(o=>o.value===previousSupplier)) supplierSelect.add(new Option(previousSupplier,previousSupplier));
        supplierSelect.value = previousSupplier;
        supplierSelect.disabled = false;
        get('goodsSupplierNote').textContent = '';
    }).catch(() => {get('goodsSupplierNote').textContent = 'Supplier list unavailable; existing assignment retained.';});
    get('quantity').min = editing ? 0 : 1;
    if (editing) {
        get('goodsName').value = goods.name;
        get('quantity').value = goods.qty;
        get('category').value = goods.category;
        get('status').value = goods.status;
    }
    get('lowStockThreshold').value = goods?.lowStockThreshold ?? '';
    updateStockPreview();
    get('goodsUnit').value = goods?.unit || 'Piece';
    get('goodsLength').value = goods?.lengthCm ?? '';
    get('goodsWidth').value = goods?.widthCm ?? '';
    get('goodsHeight').value = goods?.heightCm ?? '';
    updateGoodsVolume();
    showImage();
    get('detailPanel').hidden = true;
    get('goodsForm').hidden = false;
    get('overlay').hidden = false;
    get('goodsName').focus({ preventScroll: true });
}

function closeDrawer() {
    imageVersion++;
    imageReading = false;
    get('overlay').hidden = true;
}
// 4. Optional image upload using FileReader
function showImage() {
    get('imagePreview').hidden = !selectedImage;
    get('imagePreview').src = selectedImage || DEFAULT_IMAGE;
    get('uploadText').hidden = Boolean(selectedImage);
    get('removeImage').hidden = !selectedImage;
}

function uploadImage(file) {
    if (!file)
        return;
    imageVersion++;
    const version = imageVersion;
    imageReading = false;
    get('saveButton').disabled = false;
    get('formError').textContent = '';
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type) || file.size > 2 * 1024 * 1024) {
        get('formError').textContent = 'Choose a JPG, PNG or WebP image smaller than or equal to 2 MB.';
        get('imageFile').value = '';
        return;
    }
    imageReading = true;
    get('saveButton').disabled = true;
    const reader = new FileReader();
    reader.onload = function() {
        if (version !== imageVersion)
            return;
        // Check that the browser can actually display the selected image.
        const image = new Image();
        image.onload = function() {
            if (version !== imageVersion)
                return;
            selectedImage = reader.result;
            showImage();
            imageReading = false;
            get('saveButton').disabled = false;
        };
        image.onerror = function() {
            imageFailed(version);
        };
        image.src = reader.result;
    };
    reader.onerror = function() {
        imageFailed(version);
    };
    reader.readAsDataURL(file);
    get('imageFile').value = '';
}

function imageFailed(version) {
    if (version !== imageVersion)
        return;
    get('formError').textContent = 'The image could not be opened.';
    imageReading = false;
    get('saveButton').disabled = false;
}

function removeImage() {
    imageVersion++;
    imageReading = false;
    selectedImage = '';
    get('imageFile').value = '';
    get('saveButton').disabled = false;
    get('formError').textContent = '';
    showImage();
}

// 5. Add and update goods
// Field-level validation: display errors on submit, then update as the user corrects them.
const goodsFieldLabels = {
    quantity: 'Quantity', goodsName: 'Goods name', category: 'Category',
    goodsUnit: 'Unit', goodsLength: 'Length', goodsWidth: 'Width',
    goodsHeight: 'Height', lowStockThreshold: 'Low stock threshold'
};

function goodsFieldError(field) {
    const label = goodsFieldLabels[field.id];
    if (field.validity.badInput) return label + ' must be a number.';
    if (field.required && !field.value.trim()) return label + ' is required.';
    if (field.validity.rangeUnderflow || field.validity.rangeOverflow) {
        return label + ' must be between ' + field.min + ' and ' + field.max + '.';
    }
    if (field.validity.stepMismatch) return label + ' must be a whole number.';
    if (field.validity.tooLong) return label + ' is too long.';
    if (!field.validity.valid) return 'Enter a valid ' + label.toLowerCase() + '.';
    return '';
}

function showGoodsFieldError(field, message) {
    const errorID = field.id + 'ValidationError';
    let error = document.getElementById(errorID);
    if (!error && message) {
        error = document.createElement('span');
        error.id = errorID;
        error.className = 'goods-field-error';
        error.setAttribute('aria-live', 'polite');
        field.insertAdjacentElement('afterend', error);
    }
    if (error) {
        error.textContent = message;
        error.hidden = !message;
    }
    const descriptions = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== errorID);
    if (message) {
        field.setAttribute('aria-invalid', 'true');
        descriptions.push(errorID);
    } else {
        field.removeAttribute('aria-invalid');
    }
    if (descriptions.length) field.setAttribute('aria-describedby', descriptions.join(' '));
    else field.removeAttribute('aria-describedby');
}

function clearGoodsFieldErrors() {
    for (const id of Object.keys(goodsFieldLabels)) showGoodsFieldError(get(id), '');
}

function validateGoodsFields() {
    let firstInvalid = null;
    for (const id of Object.keys(goodsFieldLabels)) {
        const field = get(id);
        const message = goodsFieldError(field);
        showGoodsFieldError(field, message);
        if (message && !firstInvalid) firstInvalid = field;
    }
    if (firstInvalid) {
        firstInvalid.focus();
        return false;
    }
    return true;
}

// Validate and save goods details
async function submitGoods(event) {
    event.preventDefault();
    if (!requireAdmin())
        return;
    if (imageReading || !storageReady || get('saveButton').disabled)
        return;
    get('formError').textContent = '';
    if (!validateGoodsFields()) return;
    const name = get('goodsName').value.trim();
    const qty = Number(get('quantity').value);
    if (!name || !Number.isSafeInteger(qty) || qty < (editing ? 0 : 1)) {
        get('formError').textContent = 'Enter a goods name and a valid whole-number quantity.';
        return;
    }
    // Editing goods details must not change the storage assignment.
    const previous = goodsList.find(function(item) {
        return item.id === selectedID;
    });
    const thresholdRaw = get('lowStockThreshold').value;
    const threshold = thresholdRaw === '' ? null : Number(thresholdRaw);
    if (threshold !== null && (!Number.isSafeInteger(threshold) || threshold < 0 || threshold > 999999999)) {
        get('formError').textContent = 'Enter a valid whole-number low stock threshold.';
        return;
    }
    const goods = {
        id: editing ? selectedID : generateID(),
        name: name,
        qty: qty,
        category: get('category').value,
        supplierId: get('goodsSupplier').value || null,
        status: get('status').value,
        lowStockThreshold: threshold,
        image: selectedImage,
        unit: get('goodsUnit').value,
        lengthCm: Number(get('goodsLength').value),
        widthCm: Number(get('goodsWidth').value),
        heightCm: Number(get('goodsHeight').value)
    };
    if (!hasDimensions(goods)) {
        get('formError').textContent = 'Enter valid dimensions.';
        return;
    }
    if (qty < allocatedQuantity(goods.id)) {
        get('formError').textContent = 'Quantity cannot be lower than allocated stock (' + allocatedQuantity(goods.id) + '). Unassign goods first.';
        return;
    }
    if (previous && allocatedQuantity(goods.id) > 0 && (previous.unit || 'Piece') !== goods.unit) {
        get('formError').textContent = 'Unassign all goods before changing the storage unit.';
        return;
    }
    for (const a of allocationsFor(goods.id)) {
        const rack = warehouseLayout.racks.find(r => r.id === a.rackId);
        if (rack && previous && previous.status !== goods.status) {
            const reason = rackStorageRestriction(goods, rack);
            if (reason) {
                get('formError').textContent = reason + ' Retrieve incompatible goods before changing handling type.';
                return;
            }
        }
        if (rack && hasDimensions(rack)) {
            const error = capacityError({ ...goods, qty: a.qty }, rack, a.level, goodsList, true, goods.id);
            if (error) {
                get('formError').textContent = a.rackId + ' L' + a.level + ': ' + error;
                return;
            }
        }
    }
    // Same name and category may still be a different product; warn instead of blocking.
    const changedIdentity = !previous || normalizeGoodsName(previous.name) !== normalizeGoodsName(goods.name) || previous.category !== goods.category;
    const duplicate = changedIdentity && duplicateGoods(goods.name, goods.category, goods.id);
    if (duplicate && !confirm('Possible duplicate: ' + duplicate.id + ' — ' + duplicate.name + '. Save as a separate goods record anyway?')) {
        get('formError').textContent = 'Possible duplicate. Check ' + duplicate.id + ' before saving.';
        return;
    }
    const wasEditing = editing;
    get('saveButton').disabled = true;
    let saved;
    try {
        saved = await apiRequest(wasEditing ? '/api/stockroom/goods/' + encodeURIComponent(goods.id) : '/api/stockroom/goods', wasEditing ? 'PUT' : 'POST', { ...goods, version: previous?.version });
    } catch (e) {
        get('formError').textContent = e.message;
        get('saveButton').disabled = false;
        return;
    }
    const refreshed = await refreshDatabase();
    if (!refreshed) {
        closeDrawer();
        showToast('Saved to MySQL. Refresh required.');
        return;
    }
    get('search').value = '';
    get('filter').value = 'all';
    get('assignmentFilter').value = 'all';
    displayGoods();
    refreshRack();
    closeDrawer();
    showToast(wasEditing ? 'Goods updated.' : saved.id + ' added successfully.');
}

// 6. View and delete goods
// Goods details, editing and deactivation
function viewDetails(id) {
    const goods = goodsList.find(function(item) {
        return item.id === id;
    });
    if (!goods)
        return;
    selectedID = id;
    get('drawerTitle').textContent = goods.name;
    get('detailImage').src = goods.image || DEFAULT_IMAGE;
    get('detailImage').classList.toggle('default', !goods.image);
    const fields = get('detailFields');
    fields.innerHTML = '';
    const details = [
        ['Goods ID', goods.id], ['Category', goods.category], ['Supplier ID', goods.supplierId || 'Not assigned'], ['Company-wide quantity', goods.qty + ' ' + unitText(goods)],
        ['Dimensions per unit', dimensionsText(goods)], ['Volume per unit', hasDimensions(goods) ? cubicCentimetres(volume(goods)) : 'Not set'],
        ['Stock availability', stockAvailability(goods)], ['Low stock threshold', goods.lowStockThreshold ?? 'Not set'],
        ['Allocated quantity', allocatedQuantity(goods.id) + ' ' + unitText(goods)], ['Unassigned quantity', unassignedQuantity(goods) + ' ' + unitText(goods)], ...warehouses.map(w => [w.name + ' · total stored', allocationsFor(goods.id).filter(a => a.warehouseId === w.id).reduce((sum, a) => sum + a.qty, 0) + ' ' + unitText(goods)]), ...allocationsFor(goods.id).map(a => [locationPositionText(a.rackId, a.level), a.qty + ' ' + unitText({ ...goods, qty: a.qty })]), ['Status', goods.status]
    ];
    for (const pair of details) {
        const row = document.createElement('div');
        row.className = 'detail-row';
        const label = document.createElement('span');
        label.className = 'muted';
        label.textContent = pair[0];
        const value = document.createElement('b');
        value.textContent = pair[1];
        row.append(label, value);
        fields.appendChild(row);
    }
    get('locateGoodsButton').disabled = !hasGoodsLocation(id);
    get('locateGoodsHint').textContent = hasGoodsLocation(id) ? 'Open storage locations on the warehouse map.' : 'No active storage location assigned yet.';
    get('detailError').textContent = '';
    get('editButton').disabled = !storageReady;
    get('deleteButton').disabled = !storageReady;
    get('goodsForm').hidden = true;
    get('detailPanel').hidden = false;
    get('overlay').hidden = false;
}

function editGoods() {
    const goods = goodsList.find(function(item) {
        return item.id === selectedID;
    });
    if (goods)
        openForm(goods);
}

async function deleteGoods() {
    if (!requireAdmin())
        return;
    if (!storageReady || get('deleteButton').disabled)
        return;
    const item = goodsList.find(g => g.id === selectedID);
    if (!item)
        return;
    if (!confirm('Delete this goods record from active inventory? Allocated goods cannot be deleted.'))
        return;
    get('deleteButton').disabled = true;
    try {
        await apiRequest('/api/stockroom/goods/' + encodeURIComponent(item.id), 'DELETE', { version: item.version });
    }
    catch (e) {
        get('detailError').textContent = e.message;
        get('deleteButton').disabled = false;
        return;
    }
    if (!await refreshDatabase()) {
        closeDrawer();
        showToast('Deleted in MySQL. Refresh required.');
        return;
    }
    displayGoods();
    refreshRack();
    closeDrawer();
    showToast('Goods deleted.');
}

// Inventory display settings
function setGoodsView(view) {
    goodsView = view;
    get('goodsList').classList.toggle('list-view', view === 'rows');
    get('gridButton').setAttribute('aria-pressed', String(view === 'cards'));
    get('listButton').setAttribute('aria-pressed', String(view === 'rows'));
    get('tableButton').setAttribute('aria-pressed', String(view === 'table'));
    displayGoods();
}

// Connect form and inventory controls once, after HTML is loaded.
function updateGoodsVolume() {
    const item = {
        lengthCm: Number(get('goodsLength').value),
        widthCm: Number(get('goodsWidth').value),
        heightCm: Number(get('goodsHeight').value)
    };
    get('goodsVolume').textContent = hasDimensions(item) ? 'Volume per unit: ' + cubicCentimetres(volume(item)) : 'Enter all three dimensions.';
}

// Register goods event handlers
function initGoods() {
    for (const id of ['goodsLength', 'goodsWidth', 'goodsHeight'])
        get(id).oninput = updateGoodsVolume;
    get('gridButton').onclick = function() {
        setGoodsView('cards');
    };
    get('listButton').onclick = function() {
        setGoodsView('rows');
    };
    get('tableButton').onclick = function() {
        setGoodsView('table');
    };
    const upload = document.querySelector('.upload');
    upload.ondragover = function(event) {
        event.preventDefault();
        upload.classList.add('dragging');
    };
    upload.ondragleave = function() {
        upload.classList.remove('dragging');
    };
    upload.ondrop = function(event) {
        event.preventDefault();
        upload.classList.remove('dragging');
        uploadImage(event.dataTransfer.files[0]);
    };
    get('addButton').onclick = function() {
        openForm();
    };
    get('closeButton').onclick = closeDrawer;
    get('cancelButton').onclick = closeDrawer;
    get('overlay').onclick = function(event) {
        if (event.target === get('overlay'))
            closeDrawer();
    };
    document.addEventListener('keydown', function(event) {
        if (event.key === 'Escape')
            closeDrawer();
    });
    get('search').oninput = displayGoods;
    get('filter').onchange = displayGoods;
    get('goodsWarehouseFilter').onchange = displayGoods;
    get('assignmentFilter').onchange = displayGoods;
    get('unassignedMetric').onclick = function() {
        const filter = get('assignmentFilter');
        filter.value = filter.value === 'unassigned' ? 'all' : 'unassigned';
        if (filter.value === 'unassigned') {
            get('search').value = '';
            get('filter').value = 'all';
        }
        displayGoods();
    };
    get('quantity').oninput = updateStockPreview;
    get('lowStockThreshold').oninput = updateStockPreview;
    get('imageFile').onchange = function() {
        uploadImage(this.files[0]);
    };
    get('removeImage').onclick = removeImage;
    get('goodsForm').onsubmit = submitGoods;
    for (const id of Object.keys(goodsFieldLabels)) {
        const field = get(id);
        const revalidate = () => {
            if (field.hasAttribute('aria-invalid')) showGoodsFieldError(field, goodsFieldError(field));
        };
        field.addEventListener('input', revalidate);
        field.addEventListener('change', revalidate);
    }
    get('locateGoodsButton').onclick = function() {
        openGoodsLocation(selectedID);
    };
    get('editButton').onclick = editGoods;
    get('deleteButton').onclick = deleteGoods;

    if (!storageReady) {
        get('storageWarning').textContent = 'MySQL database could not be read. Check the ims_integration database and .env settings, then refresh.';
        get('storageWarning').hidden = false;
    }
    get('addButton').disabled = !storageReady;
    displayGoods();
}


