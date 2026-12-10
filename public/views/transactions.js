// Stock Transactions & Analytic Reports module.
let transactionsList = [];
let transactionsReady = false;
let selectedTxId = null;
let editingTx = false;
let txSaving = false;
let txInitialized = false;

let selectedTxIds = new Set();
let pendingDeleteItems = [];

let reportHistory = [];
let currentReportResult = null;

const REPORT_SORT_OPTIONS = {
    'Stock Movement Summary': [
        ['newest', 'Date (Newest first)'],
        ['qty_desc', 'Quantity (Highest first)'],
        ['qty_asc', 'Quantity (Lowest first)'],
        ['name_asc', 'Goods name (A–Z)'],
        ['type_asc', 'Transaction type']
    ],
    'Inventory Stock & Alerts': [
        ['name_asc', 'Goods name (A–Z)'],
        ['qty_desc', 'Total quantity (Highest first)'],
        ['qty_asc', 'Total quantity (Lowest first)'],
        ['unassigned_desc', 'Unassigned stock (Highest first)'],
        ['status_asc', 'Stock status']
    ],
    'Warehouse Rack Utilization': [
        ['rack_asc', 'Rack ID (A–Z)'],
        ['util_desc', 'Utilization % (Highest first)'],
        ['util_asc', 'Utilization % (Lowest first)'],
        ['zone_asc', 'Zone name (A–Z)']
    ]
};

function txDateText(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Unknown';
    const p = n => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function txLocationLabel(loc) {
    if (!loc) return 'Unassigned';
    return `${getZone(loc.rackId)} / ${loc.rackId} · L${loc.level}`;
}

function txTypeBadgeClass(type) {
    if (type === 'Stock-in') return '';
    if (type === 'Stock-out') return 'low';
    return 'warning';
}

// 1. Page Tab Switching (Stock Transactions vs Analytic Reports)
function showTransactionPage(page) {
    if (!txInitialized) initTransactions();
    const isReports = page === 'reports';
    get('transactionsTitle').textContent = isReports ? 'Analytic Reports' : 'Stock Transactions';
    get('transactionsSubtitle').textContent = isReports
        ? 'Generate real-time inventory, movement, and rack utilization reports and export to CSV.'
        : 'Record, inspect, and audit stock-in, stock-out, and rack transfer movements.';
    get('txView').hidden = isReports;
    get('reportsView').hidden = !isReports;
    get('txAddButton').hidden = isReports;
    get('txTabTransactions').setAttribute('aria-pressed', String(!isReports));
    get('txTabTransactions').setAttribute('aria-selected', String(!isReports));
    get('txTabReports').setAttribute('aria-pressed', String(isReports));
    get('txTabReports').setAttribute('aria-selected', String(isReports));
    highlightNavigation(isReports ? 'reports' : 'transactions', isReports ? 'Analytic Reports' : 'Stock Transactions');
    if (isReports) void loadReportHistory();
    else void loadTransactions();
}

// 2. Load & Render Transactions
async function loadTransactions() {
    if (!isAdmin()) return false;
    try {
        const data = await apiRequest('/api/transactions');
        if (!Array.isArray(data)) throw new Error('Invalid server response.');
        transactionsList = data;
        transactionsReady = true;
        get('txWarning').hidden = true;
        get('txAddButton').disabled = false;
        displayTransactions();
        return true;
    } catch (e) {
        transactionsReady = false;
        get('txWarning').textContent = e.message;
        get('txWarning').hidden = false;
        get('txAddButton').disabled = true;
        displayTransactions();
        return false;
    }
}

function updateTransactionMetrics() {
    let inUnits = 0, outUnits = 0, transfers = 0;
    for (const t of transactionsList) {
        if (t.type === 'Stock-in') inUnits += t.qty;
        else if (t.type === 'Stock-out') outUnits += t.qty;
        else transfers++;
    }
    get('txTotalCount').textContent = transactionsList.length;
    get('txStockInUnits').textContent = inUnits.toLocaleString('en');
    get('txStockOutUnits').textContent = outUnits.toLocaleString('en');
    get('txTransferCount').textContent = transfers;
}

function syncBulkSelectionUI(visibleRows = []) {
    visibleRows = visibleRows.filter(t=>t.editable !== false);
    const validIds = new Set(transactionsList.filter(t=>t.editable !== false).map(t => t.id));
    for (const id of [...selectedTxIds]) {
        if (!validIds.has(id)) selectedTxIds.delete(id);
    }
    const count = selectedTxIds.size;
    const bulkBtn = get('txBulkDelete');
    bulkBtn.hidden = count === 0;
    bulkBtn.disabled = !transactionsReady || count === 0;
    bulkBtn.textContent = `Delete selected (${count})`;

    const selectAll = get('txSelectAll');
    if (!visibleRows.length) {
        selectAll.checked = false;
        selectAll.indeterminate = false;
        selectAll.disabled = true;
    } else {
        selectAll.disabled = !transactionsReady;
        const checkedVisible = visibleRows.filter(r => selectedTxIds.has(r.id)).length;
        selectAll.checked = checkedVisible === visibleRows.length;
        selectAll.indeterminate = checkedVisible > 0 && checkedVisible < visibleRows.length;
    }
}

function getFilteredTransactions() {
    const search = get('txSearch').value.trim().toLowerCase();
    const typeFilter = get('txTypeFilter').value;
    const sort = get('txSort').value;

    const rows = transactionsList.filter(t => {
        if (typeFilter !== 'all' && t.type !== typeFilter) return false;
        const hay = [
            t.id, t.type, t.goodsId, t.goodsName, t.recordedBy, t.remarks,
            txLocationLabel(t.source), txLocationLabel(t.destination)
        ].join(' ').toLowerCase();
        return hay.includes(search);
    });

    if (sort === 'oldest') rows.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    else if (sort === 'qty_desc') rows.sort((a, b) => b.qty - a.qty);
    else if (sort === 'goods_asc') rows.sort((a, b) => a.goodsName.localeCompare(b.goodsName));
    return rows;
}

function displayTransactions() {
    const tbody = get('txTableBody');
    tbody.replaceChildren();
    const rows = getFilteredTransactions();

    for (const item of rows) {
        const tr = tbody.insertRow();

        const checkCell = tr.insertCell();
        checkCell.className = 'tx-check-col';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = selectedTxIds.has(item.id);
        cb.disabled = !transactionsReady || item.editable === false;
        cb.setAttribute('aria-label', `Select ${item.id}`);
        cb.onchange = () => {
            if (cb.checked) selectedTxIds.add(item.id);
            else selectedTxIds.delete(item.id);
            syncBulkSelectionUI(rows);
        };
        checkCell.appendChild(cb);

        const idCell = tr.insertCell();
        const idBtn = document.createElement('button');
        idBtn.type = 'button';
        idBtn.className = 'rack-name';
        idBtn.textContent = item.id;
        idBtn.onclick = () => viewTransaction(item.id);
        idCell.appendChild(idBtn);

        tr.insertCell().textContent = txDateText(item.createdAt);

        const typeCell = tr.insertCell();
        typeCell.className = 'status ' + txTypeBadgeClass(item.type);
        typeCell.textContent = '● ' + item.type;

        tr.insertCell().textContent = `${item.goodsId} · ${item.goodsName}`;
        tr.insertCell().textContent = item.type === 'Stock-in' ? 'External Supplier' : txLocationLabel(item.source);
        tr.insertCell().textContent = item.type === 'Stock-out' ? 'External Dispatch' : txLocationLabel(item.destination);

        const qtyCell = tr.insertCell();
        qtyCell.className = 'rack-number';
        const sign = item.type === 'Stock-in' ? '+' : item.type === 'Stock-out' ? '−' : '';
        qtyCell.textContent = `${sign}${item.qty} ${unitText({ qty: item.qty, unit: item.goodsUnit })}`;

        tr.insertCell().textContent = item.recordedBy;

        const actionCell = tr.insertCell();
        const actions = document.createElement('div');
        actions.className = 'tx-row-actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'table-edit';
        editBtn.textContent = 'Update';
        editBtn.disabled = !transactionsReady;
        editBtn.onclick = () => openTransactionForm(item);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'table-edit danger';
        delBtn.textContent = 'Delete';
        delBtn.disabled = !transactionsReady;
        delBtn.onclick = () => openDeleteConfirm([item]);

        actions.append(editBtn, delBtn);
        actionCell.appendChild(actions);
    }

    get('txCount').textContent = `${rows.length} transaction${rows.length === 1 ? '' : 's'} found`;
    if (rows.length === 0) {
        const cell = tbody.insertRow().insertCell();
        cell.colSpan = 10;
        cell.textContent = transactionsReady ? 'No transactions found.' : 'Transactions not loaded.';
    }
    syncBulkSelectionUI(rows);
    updateTransactionMetrics();
}

// 3. Add / Update Transaction Drawer
function closeDeleteConfirm() {
    const modal = document.getElementById('txConfirmOverlay');
    if (modal) modal.hidden = true;
    pendingDeleteItems = [];
}

function closeTransactionDrawer() {
    const overlay = document.getElementById('txOverlay');
    if (overlay) overlay.hidden = true;
    closeDeleteConfirm();
}

function populateTransactionGoods(selectedGoodsId) {
    const select = get('txGoods');
    select.replaceChildren();
    const sorted = goodsList.slice().sort((a, b) => a.name.localeCompare(b.name));
    for (const g of sorted) {
        select.add(new Option(`${g.id} · ${g.name} (${g.qty} total / ${unassignedQuantity(g)} unassigned)`, g.id));
    }
    if (selectedGoodsId && sorted.some(g => g.id === selectedGoodsId)) select.value = selectedGoodsId;
}

function populateRackDestinations(select, selectedValue, includeUnassigned) {
    select.replaceChildren();
    if (includeUnassigned) select.add(new Option('Unassigned (Holding Area)', ''));
    const racks = warehouseLayout.racks.slice().sort((a, b) => a.id.localeCompare(b.id));
    for (const r of racks) {
        const levels = rackLevels(r);
        for (let l = 1; l <= levels; l++) {
            const val = JSON.stringify({ rackId: r.id, level: l });
            select.add(new Option(`${getZone(r.id)} / ${r.id} · Level ${l}`, val));
        }
    }
    if (selectedValue && !Array.from(select.options).some(o => o.value === selectedValue)) select.add(new Option('Previous location (unavailable)',selectedValue));
    if (selectedValue) select.value = selectedValue;
}

function populateTransactionSources(goods, selectedValue) {
    const select = get('txSource');
    select.replaceChildren();
    if (!goods) return;
    const unassigned = unassignedQuantity(goods);
    select.add(new Option(`Unassigned (${unassigned} available)`, ''));
    for (const a of allocationsFor(goods.id)) {
        const val = JSON.stringify({ rackId: a.rackId, level: a.level });
        select.add(new Option(`${getZone(a.rackId)} / ${a.rackId} · L${a.level} (${a.qty} available)`, val));
    }
    if (selectedValue && !Array.from(select.options).some(o => o.value === selectedValue)) select.add(new Option('Previous location (unavailable)',selectedValue));
    if (selectedValue) select.value = selectedValue;
}

function syncTransactionFormFields(presetSource = null, presetDest = null) {
    const type = get('txType').value;
    const goods = goodsList.find(g => g.id === get('txGoods').value);
    const showSource = type === 'Stock-out' || type === 'Transfer';
    const showDest = type === 'Stock-in' || type === 'Transfer';

    get('txSourceField').hidden = !showSource;
    get('txDestField').hidden = !showDest;

    if (goods) {
        get('txGoodsHint').textContent = `Current stock: ${goods.qty} ${unitText(goods)} · Allocated: ${allocatedQuantity(goods.id)} · Unassigned: ${unassignedQuantity(goods)}`;
    } else {
        get('txGoodsHint').textContent = 'No goods available in inventory.';
    }

    if (showSource) populateTransactionSources(goods, presetSource);
    if (showDest) populateRackDestinations(get('txDest'), presetDest, true);
    updateTransactionQtyHint();
}

function updateTransactionQtyHint() {
    const type = get('txType').value;
    const goods = goodsList.find(g => g.id === get('txGoods').value);
    const qtyInput = get('txQty');
    const maxBtn = get('txMax');
    const hint = get('txQtyHint');

    if (!goods) {
        maxBtn.disabled = true;
        hint.textContent = '';
        return;
    }

    if (type === 'Stock-in') {
        qtyInput.removeAttribute('max');
        maxBtn.disabled = true;
        hint.textContent = 'Increases total inventory stock.';
        return;
    }

    const srcVal = get('txSource').value;
    const src = srcVal ? JSON.parse(srcVal) : null;
    const available = src
        ? (allocationsFor(goods.id).find(a => a.rackId === src.rackId && a.level === src.level)?.qty || 0)
        : unassignedQuantity(goods);

    qtyInput.max = available;
    maxBtn.disabled = available <= 0;
    hint.textContent = `Available from selected source: ${available} ${unitText({ qty: available, unit: goods.unit })}`;
}

function openTransactionForm(item = null) {
    if (!requireAdmin()) return;
    if (item && item.editable === false) {showToast('This record is protected. Correct stock in its originating module.');return;}
    if (!transactionsReady || !storageReady) { showToast('Database is unavailable. Refresh first.'); return; }
    if (!goodsList.length) { showToast('Add goods in Inventory before recording transactions.'); return; }

    get('txForm').reset();
    get('txFormError').textContent = '';
    get('txSave').disabled = false;
    editingTx = Boolean(item);
    selectedTxId = editingTx ? item.id : null;

    get('txDrawerTitle').textContent = editingTx ? `Update ${item.id}` : 'Add stock transaction';
    get('txSave').textContent = editingTx ? 'Save changes' : 'Save transaction';
    get('txFormDelete').hidden = !editingTx;
    get('txID').value = editingTx ? item.id : 'Assigned on save';
    get('txDateLabel').hidden = !editingTx;
    get('txDate').value = editingTx ? txDateText(item.createdAt) : '';
    get('txType').value = editingTx ? item.type : 'Stock-in';
    get('txRecordedBy').value = window.currentUser.id;
    get('txRecordedBy').readOnly = true;
    get('txRemarks').value = editingTx ? item.remarks : '';
    get('txRemarksCount').textContent = `${get('txRemarks').value.length} / 255`;

    populateTransactionGoods(editingTx ? item.goodsId : null);
    const srcStr = item?.source ? JSON.stringify(item.source) : '';
    const dstStr = item?.destination ? JSON.stringify(item.destination) : '';
    syncTransactionFormFields(srcStr, dstStr);
    if (editingTx) get('txQty').value = item.qty;

    get('txDetailPanel').hidden = true;
    get('txForm').hidden = false;
    get('txOverlay').hidden = false;
    get('txRecordedBy').focus({ preventScroll: true });
}

async function submitTransaction(event) {
    event.preventDefault();
    if (!requireAdmin() || txSaving || !transactionsReady) return;

    const type = get('txType').value;
    const goodsId = get('txGoods').value;
    const recordedBy = get('txRecordedBy').value.trim();
    const qty = Number(get('txQty').value);
    const remarks = get('txRemarks').value.trim();
    const source = (type === 'Stock-out' || type === 'Transfer') && get('txSource').value
        ? JSON.parse(get('txSource').value) : null;
    const destination = (type === 'Stock-in' || type === 'Transfer') && get('txDest').value
        ? JSON.parse(get('txDest').value) : null;

    if (!recordedBy) { get('txFormError').textContent = 'Enter who recorded this transaction.'; return; }
    if (!goodsId) { get('txFormError').textContent = 'Select a goods item.'; return; }
    if (!Number.isSafeInteger(qty) || qty < 1) { get('txFormError').textContent = 'Enter a positive whole-number quantity.'; return; }

    const previous = editingTx ? transactionsList.find(t => t.id === selectedTxId) : null;
    if (editingTx && !previous) { get('txFormError').textContent = 'Record not found. Refresh and try again.'; return; }

    txSaving = true;
    get('txSave').disabled = true;
    try {
        const url = editingTx ? '/api/transactions/' + encodeURIComponent(previous.id) : '/api/transactions';
        const method = editingTx ? 'PUT' : 'POST';
        const saved = await apiRequest(url, method, {
            goodsId, recordedBy, type, qty, source, destination, remarks, version: previous?.version
        });
        await Promise.all([loadTransactions(), refreshDatabase()]);


        closeTransactionDrawer();
        showToast(editingTx ? `${saved.id} updated.` : `${saved.id} recorded successfully.`);
    } catch (e) {
        get('txFormError').textContent = e.message;
    } finally {
        txSaving = false;
        get('txSave').disabled = false;
    }
}

// 4. View & Delete Transactions (Single + Bulk)
function viewTransaction(id) {
    const item = transactionsList.find(t => t.id === id);
    if (!item) return;
    selectedTxId = id;
    get('txDrawerTitle').textContent = `${item.id} · ${item.type}`;
    const fields = get('txDetailFields');
    fields.replaceChildren();

    const rows = [
        ['Transaction ID', item.id],
        ['Origin', item.origin || 'Transaction'],
        ['Type', item.type],
        ['Processed date', txDateText(item.createdAt)],
        ['Goods', `${item.goodsId} · ${item.goodsName}`],
        ['Quantity', `${item.qty} ${unitText({ qty: item.qty, unit: item.goodsUnit })}`],
        ['Source', item.type === 'Stock-in' ? (item.origin === 'Goods' ? 'Opening stock / adjustment' : 'External Supplier') : txLocationLabel(item.source)],
        ['Destination', item.type === 'Stock-out' ? (item.origin === 'Goods' ? 'Quantity adjustment' : 'External Dispatch') : txLocationLabel(item.destination)],
        ['Recorded by', item.recordedBy],
        ['Remarks', item.remarks || '—']
    ];
    for (const [k, v] of rows) {
        const row = document.createElement('div');
        row.className = 'detail-row';
        const lbl = document.createElement('span');
        lbl.className = 'muted';
        lbl.textContent = k;
        const val = document.createElement('b');
        val.textContent = v;
        if (k === 'Type') val.className = 'status ' + txTypeBadgeClass(item.type);
        row.append(lbl, val);
        fields.appendChild(row);
    }

    get('txDetailError').textContent = item.editable === false ? 'Protected record: use the originating module for stock corrections, or contact your administrator.' : '';
    get('txEdit').disabled = !transactionsReady || item.editable === false;
    get('txDelete').disabled = !transactionsReady || item.editable === false;
    get('txForm').hidden = true;
    get('txDetailPanel').hidden = false;
    get('txOverlay').hidden = false;
}

function openDeleteConfirm(items) {
    if (!requireAdmin() || txSaving || !transactionsReady) return;
    if (!Array.isArray(items) || !items.length) return;
    if (items.some(t=>t.editable === false)) {showToast('Protected records cannot be deleted.');return;}
    pendingDeleteItems = items;

    get('txConfirmError').textContent = '';
    get('txConfirmYes').disabled = false;
    if (items.length === 1) {
        const t = items[0];
        get('txConfirmTitle').textContent = `Delete ${t.id}?`;
        get('txConfirmMessage').textContent = `Are you sure you want to delete ${t.id} (${t.type} of ${t.qty} ${t.goodsName})?`;
        get('txConfirmYes').textContent = 'Delete record';
    } else {
        get('txConfirmTitle').textContent = `Delete ${items.length} transactions?`;
        get('txConfirmMessage').textContent = `Are you sure you want to permanently delete ${items.length} selected transaction records (${items.map(i => i.id).join(', ')})?`;
        get('txConfirmYes').textContent = `Delete ${items.length} records`;
    }
    get('txConfirmOverlay').hidden = false;
    get('txConfirmCancel').focus({ preventScroll: true });
}

async function confirmDeleteTransactions() {
    if (!requireAdmin() || txSaving || !transactionsReady || !pendingDeleteItems.length) return;
    txSaving = true;
    get('txConfirmYes').disabled = true;
    get('txConfirmError').textContent = '';

    try {
        if (pendingDeleteItems.length === 1) {
            const item = pendingDeleteItems[0];
            await apiRequest('/api/transactions/' + encodeURIComponent(item.id), 'DELETE', { version: item.version });
            selectedTxIds.delete(item.id);
            await Promise.all([loadTransactions(), refreshDatabase()]);


            closeTransactionDrawer();
            showToast(`${item.id} deleted and stock reverted.`);
        } else {
            const payload = pendingDeleteItems.map(i => ({ id: i.id, version: i.version }));
            const res = await apiRequest('/api/transactions/bulk-delete', 'POST', { items: payload });
            for (const id of res.deletedIds || []) selectedTxIds.delete(id);
            await Promise.all([loadTransactions(), refreshDatabase()]);


            closeTransactionDrawer();
            showToast(`${res.deletedIds.length} transaction records deleted and stock reverted.`);
        }
    } catch (e) {
        get('txConfirmError').textContent = e.message;
        get('txConfirmYes').disabled = false;
    } finally {
        txSaving = false;
    }
}

// 5. Analytic Reports & CSV Export
function updateReportSortDropdown() {
    const type = get('repType').value;
    const sortSelect = get('repSort');
    sortSelect.replaceChildren();
    for (const [val, label] of REPORT_SORT_OPTIONS[type] || []) {
        sortSelect.add(new Option(label, val));
    }
    get('repDateFilters').querySelectorAll('input[type="date"]').forEach(el => {
        el.disabled = type !== 'Stock Movement Summary';
    });
}

async function generateAnalyticsReport(event) {
    event.preventDefault();
    if (!requireAdmin()) return;
    const reportType = get('repType').value;
    const sortBy = get('repSort').value;
    const generatedBy = get('repRecordedBy').value.trim() || 'Administrator';
    const fromDate = get('repFromDate').value;
    const toDate = get('repToDate').value;

    get('repGenerateBtn').disabled = true;
    try {
        const res = await apiRequest('/api/reports', 'POST', { reportType, sortBy, generatedBy, fromDate, toDate });
        currentReportResult = res;
        get('repWarning').hidden = true;
        renderReportOutput(res);
        await loadReportHistory();
        showToast(`Report ${res.report.id} generated.`);
    } catch (e) {
        get('repWarning').textContent = e.message;
        get('repWarning').hidden = false;
    } finally {
        get('repGenerateBtn').disabled = false;
    }
}

function renderReportOutput(res) {
    const { report, summary, rows } = res;
    get('repExportBtn').disabled = !rows.length;

    // 4 KPI Cards
    const m = summary.metrics || [];
    for (let i = 0; i < 4; i++) {
        get(`repM${i + 1}Label`).textContent = m[i]?.label || '';
        get(`repM${i + 1}Value`).textContent = m[i]?.value ?? '0';
    }
    get('repMetrics').hidden = false;

    // Horizontal Visual Breakdown Bars
    const bars = get('repChartBars');
    bars.replaceChildren();
    const breakdown = summary.breakdown || [];
    const maxVal = Math.max(1, ...breakdown.map(b => Number(b.value) || 0));
    get('repChartCard').hidden = breakdown.length === 0;
    for (const item of breakdown) {
        const row = document.createElement('div');
        row.className = 'rep-bar-row';
        const lbl = document.createElement('span');
        lbl.textContent = item.label;
        const track = document.createElement('div');
        track.className = 'capacity-track';
        const fill = document.createElement('span');
        fill.className = 'capacity-fill';
        const pct = item.unit === '%' ? Math.min(100, item.value) : Math.round((item.value / maxVal) * 100);
        fill.style.width = pct + '%';
        track.appendChild(fill);
        const val = document.createElement('b');
        val.textContent = item.unit === '%' ? `${item.value}%` : Number(item.value).toLocaleString('en');
        row.append(lbl, track, val);
        bars.appendChild(row);
    }

    // Dynamic Table Columns
    const thead = get('repTableHead');
    const tbody = get('repTableBody');
    thead.replaceChildren();
    tbody.replaceChildren();

    let columns = [];
    if (report.reportType === 'Stock Movement Summary') {
        columns = [
            ['id', 'Transaction ID'], ['date', 'Date & Time', v => txDateText(v)], ['type', 'Type'],
            ['goodsId', 'Goods ID'], ['goodsName', 'Goods Name'], ['from', 'From'], ['to', 'To'],
            ['qty', 'Quantity', (v, r) => `${v} ${r.unit}`], ['origin', 'Origin'], ['recordedBy', 'Recorded By']
        ];
    } else if (report.reportType === 'Inventory Stock & Alerts') {
        columns = [
            ['goodsId', 'Goods ID'], ['goodsName', 'Goods Name'], ['category', 'Category'],
            ['totalQty', 'Total Qty', (v, r) => `${v} ${r.unit}`], ['allocatedQty', 'Allocated'],
            ['unassignedQty', 'Unassigned'], ['safetyStatus', 'Safety'], ['stockStatus', 'Availability']
        ];
    } else {
        columns = [
            ['rackId', 'Rack ID'], ['zoneName', 'Zone'], ['levels', 'Levels'],
            ['usedM3', 'Used Volume (m³)', v => v.toFixed(4)],
            ['capacityM3', 'Capacity (m³)', v => v === null ? 'Not set' : v.toFixed(4)],
            ['utilizationPct', 'Utilization', v => v === null ? 'Unknown' : `${v}%`]
        ];
    }

    const headRow = thead.insertRow();
    for (const [, title] of columns) {
        const th = document.createElement('th');
        th.textContent = title;
        headRow.appendChild(th);
    }

    if (!rows.length) {
        const cell = tbody.insertRow().insertCell();
        cell.colSpan = columns.length;
        cell.textContent = 'No records match this report criteria.';
    } else {
        for (const r of rows) {
            const tr = tbody.insertRow();
            for (const [key, , fmt] of columns) {
                const td = tr.insertCell();
                td.textContent = fmt ? fmt(r[key], r) : (r[key] ?? '—');
            }
        }
    }

    get('repResultTitle').textContent = `${report.id} · ${report.reportType}`;
    get('repResultMeta').textContent = `${rows.length} rows · Generated ${txDateText(report.generatedAt)}`;
    get('repResultHeader').hidden = false;
    get('repTableWrap').hidden = false;
}

function exportReportToCSV() {
    if (!currentReportResult || !currentReportResult.rows.length) return;
    const { report, rows } = currentReportResult;
    const keys = Object.keys(rows[0]);
    const escapeCSV = val => `"${String(val ?? '').replaceAll('"', '""')}"`;
    const lines = [
        keys.map(escapeCSV).join(','),
        ...rows.map(r => keys.map(k => escapeCSV(r[k])).join(','))
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.id}_${report.reportType.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${a.download}`);
}

async function loadReportHistory() {
    if (!isAdmin()) return;
    try {
        const list = await apiRequest('/api/reports');
        reportHistory = Array.isArray(list) ? list : [];
        const tbody = get('repHistoryBody');
        tbody.replaceChildren();
        for (const r of reportHistory) {
            const tr = tbody.insertRow();
            tr.insertCell().textContent = r.id;
            tr.insertCell().textContent = r.reportType;
            tr.insertCell().textContent = r.sortBy;
            const cnt = tr.insertCell();
            cnt.className = 'rack-number';
            cnt.textContent = r.rowCount;
            tr.insertCell().textContent = r.generatedBy;
            tr.insertCell().textContent = txDateText(r.generatedAt);
            const act = tr.insertCell();
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'table-edit danger';
            del.textContent = 'Delete';
            del.onclick = async () => {
                if (!confirm(`Delete report log ${r.id}?`)) return;
                await apiRequest('/api/reports/' + encodeURIComponent(r.id), 'DELETE');
                await loadReportHistory();
                showToast(`${r.id} removed from log.`);
            };
            act.appendChild(del);
        }
        get('repHistoryCount').textContent = `${reportHistory.length} report${reportHistory.length === 1 ? '' : 's'} logged`;
        if (!reportHistory.length) {
            const cell = tbody.insertRow().insertCell();
            cell.colSpan = 7;
            cell.textContent = 'No reports generated yet.';
        }
    } catch (e) {
        get('repWarning').textContent = e.message;
        get('repWarning').hidden = false;
    }
}

function initTransactions() {
    if (txInitialized) return;
    txInitialized = true;
    get('txTabTransactions').onclick = () => showTransactionPage('transactions');
    get('txTabReports').onclick = () => showTransactionPage('reports');
    get('txAddButton').onclick = () => openTransactionForm();
    get('txRefresh').onclick = loadTransactions;
    get('txSearch').oninput = displayTransactions;
    get('txTypeFilter').onchange = displayTransactions;
    get('txSort').onchange = displayTransactions;

    get('txSelectAll').onchange = () => {
        const rows = getFilteredTransactions().filter(t=>t.editable !== false);
        if (get('txSelectAll').checked) rows.forEach(r => selectedTxIds.add(r.id));
        else rows.forEach(r => selectedTxIds.delete(r.id));
        displayTransactions();
    };
    get('txBulkDelete').onclick = () => {
        const items = transactionsList.filter(t => selectedTxIds.has(t.id));
        openDeleteConfirm(items);
    };

    get('txClose').onclick = closeTransactionDrawer;
    get('txCancel').onclick = closeTransactionDrawer;
    get('txOverlay').onclick = e => { if (e.target === get('txOverlay')) closeTransactionDrawer(); };
    get('txType').onchange = () => syncTransactionFormFields();
    get('txGoods').onchange = () => syncTransactionFormFields();
    get('txSource').onchange = updateTransactionQtyHint;
    get('txMax').onclick = () => {
        if (get('txQty').max) get('txQty').value = get('txQty').max;
    };
    get('txRemarks').oninput = () => {
        get('txRemarksCount').textContent = `${get('txRemarks').value.length} / 255`;
    };
    get('txForm').onsubmit = submitTransaction;
    get('txEdit').onclick = () => {
        const item = transactionsList.find(t => t.id === selectedTxId);
        if (item) openTransactionForm(item);
    };
    get('txDelete').onclick = () => {
        const item = transactionsList.find(t => t.id === selectedTxId);
        if (item) openDeleteConfirm([item]);
    };
    get('txFormDelete').onclick = () => {
        const item = transactionsList.find(t => t.id === selectedTxId);
        if (item) openDeleteConfirm([item]);
    };

    get('txConfirmClose').onclick = closeDeleteConfirm;
    get('txConfirmCancel').onclick = closeDeleteConfirm;
    get('txConfirmOverlay').onclick = e => { if (e.target === get('txConfirmOverlay')) closeDeleteConfirm(); };
    get('txConfirmYes').onclick = confirmDeleteTransactions;

    get('repType').onchange = updateReportSortDropdown;
    get('repForm').onsubmit = generateAnalyticsReport;
    get('repExportBtn').onclick = exportReportToCSV;
    get('repRefresh').onclick = loadReportHistory;
    updateReportSortDropdown();
}