// JSON backups are local files, not an online database or cloud sync.
let pendingBackup = null;
let backupReadVersion = 0;
function backupStatus(message, error = false) {
    get('backupStatus').textContent = message;
    get('backupStatus').classList.toggle('error', error);
}
function createBackup() {
    if (!isAdmin()) throw new Error('Administrator permission required.');
    if (!storageReady || !layoutReady) throw new Error('Current browser data could not be read.');
    return {
        format: 'stockroom-backup', version: 1,
        exportedAt: new Date().toISOString(),
        inventory: {goods: goodsList, locations: goodsLocations, nextNumber},
        layout: warehouseLayout,
        theme: document.body.classList.contains('dark') ? 'dark' : 'light'
    };
}
function exportBackup() {
    try {
        const backup = createBackup();
        const url = URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)], {type:'application/json'}));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'stockroom-backup-' + backup.exportedAt.slice(0,10) + '.json';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        backupStatus('Backup file prepared. Keep it in a safe place.');
    } catch (error) { backupStatus(error.message, true); }
}
function validateBackup(data) {
    const fail = message => { throw new Error(message); };
    const record = v => v && typeof v === 'object' && !Array.isArray(v);
    const positive = v => Number.isSafeInteger(v) && v > 0;
    const text = v => typeof v === 'string' && v.trim().length > 0;
    if (!record(data) || data.format !== 'stockroom-backup' || data.version !== 1) fail('Not a supported Stockroom backup file.');
    const inv = data.inventory, layout = data.layout;
    if (!record(inv) || !Array.isArray(inv.goods) || !Array.isArray(inv.locations) || !positive(inv.nextNumber)) fail('Invalid inventory data.');
    if (!record(layout) || !Array.isArray(layout.zones) || !Array.isArray(layout.racks) || !positive(layout.nextRack) || !positive(layout.nextZone)) fail('Invalid warehouse data.');
    if (!['light','dark'].includes(data.theme)) fail('Invalid theme.');
    function uniqueIDs(items, pattern, next) {
        const ids = new Set();
        for (const item of items) {
            if (!record(item) || typeof item.id !== 'string' || !pattern.test(item.id) || ids.has(Number(item.id.slice(1))) || !positive(Number(item.id.slice(1))) || Number(item.id.slice(1)) >= next) fail('Invalid or duplicate ID / ID counter.');
            ids.add(Number(item.id.slice(1)));
        }
    }
    uniqueIDs(inv.goods, /^G\d+$/, inv.nextNumber);
    uniqueIDs(layout.racks, /^R\d+$/, layout.nextRack);
    uniqueIDs(layout.zones, /^Z\d+$/, layout.nextZone);
    function checkDimensions(item) {
        const keys = ['lengthCm','widthCm','heightCm'];
        // Legacy objects may have no physical dimensions yet.
        if (keys.some(k => item[k] != null && item[k] !== '') && !hasDimensions(item)) fail('Invalid physical dimensions: '+item.id);
    }
    for (const g of inv.goods) {
        if (!text(g.name) || !text(g.category) || !text(g.status) || !Number.isSafeInteger(g.qty) || g.qty < 0) fail('Invalid goods record: '+g.id);
        if (g.unit != null && !text(g.unit)) fail('Invalid storage unit: '+g.id);
        if (g.lowStockThreshold != null && (!Number.isSafeInteger(g.lowStockThreshold) || g.lowStockThreshold<0)) fail('Invalid stock threshold: '+g.id);
        if (g.image != null && g.image !== '' && (typeof g.image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(g.image))) fail('Invalid image data: '+g.id);
        checkDimensions(g);
    }
    for (const item of [...layout.zones,...layout.racks]) {
        if (!['x','y','w','h'].every(k=>Number.isFinite(item[k]))) fail('Invalid map coordinates: '+item.id);
    }
    for (const zone of layout.zones) if (!text(zone.name)) fail('Invalid zone name.');
    for (const rack of layout.racks) {
        if (rack.levels != null && (!positive(rack.levels) || rack.levels > 20)) fail('Invalid rack levels: '+rack.id);
        checkDimensions(rack);
    }
    if (!validLayout(layout)) fail('Warehouse objects overlap or exceed their boundaries.');
    if (!inv.locations.every(record) || !validAllocations(inv.goods,inv.locations)) fail('Invalid storage quantities or duplicate allocations.');
    for (const a of inv.locations) {
        const rack = layout.racks.find(r=>r.id===a.rackId);
        if (!rack || a.level > rackLevels(rack)) fail('Storage assignment refers to a missing rack or level.');
        const g = inv.goods.find(g=>g.id===a.goodsId);
        if (hasDimensions(g) && hasDimensions(rack)) {
            const error = capacityError({...g,qty:a.qty},rack,a.level,inv.goods,true,g.id,inv.locations);
            if (error) fail(g.id+': '+error);
        }
    }
    return data;
}
function clearBackup() {
    backupReadVersion++;
    pendingBackup = null;
    get('backupFile').value = '';
    get('backupPreview').hidden = true;
    backupStatus('');
}
async function readBackup(file) {
    if (!requireAdmin()) return;
    clearBackup();
    if (!file) return;
    const version = backupReadVersion;
    try {
        if (file.size > 20*1024*1024) throw new Error('Backup file exceeds 20 MB.');
        const data = validateBackup(JSON.parse(await file.text()));
        if (version !== backupReadVersion) return;
        pendingBackup = data;
        get('backupSummary').textContent = data.inventory.goods.length+' goods types · '+data.inventory.locations.length+' storage assignments · '+data.layout.zones.length+' zones · '+data.layout.racks.length+' racks';
        get('backupPreview').hidden = false;
        backupStatus('Backup validated. Review the summary before restoring.');
    } catch (error) { if (version === backupReadVersion) backupStatus('Cannot read backup: '+error.message, true); }
}
function writeBackup(data) {
    if (!isAdmin()) throw new Error('Administrator permission required.');
    validateBackup(data);
    const entries = [[STORAGE_KEY,JSON.stringify(data.inventory)],[LAYOUT_KEY,JSON.stringify(data.layout)],['stockroom-theme',data.theme]];
    const old = entries.map(([key]) => [key,localStorage.getItem(key)]);
    try {
        // Remove existing entries first to avoid temporary double storage usage.
        for (const [key] of entries) localStorage.removeItem(key);
        for (const [key,value] of entries) localStorage.setItem(key,value);
    } catch (error) {
        try {
            for (const [key] of entries) localStorage.removeItem(key);
            for (const [key,value] of old) if (value !== null) localStorage.setItem(key,value);
        } catch (rollbackError) { throw new Error('Restore and rollback failed. Use your saved backup before editing again.'); }
        throw new Error('Restore failed. Previous browser data was restored.');
    }
}
function restoreBackup() {
    backupStatus('Database restore is not enabled. Use MySQL Workbench.',true);
}
function initSettings() {
    get('darkCheck').checked = document.body.classList.contains('dark');
    get('darkCheck').onchange = changeTheme;
    get('exportBackup').onclick = exportBackup;
    get('chooseBackup').onclick = () => get('backupFile').click();
    get('backupFile').onchange = function() { readBackup(this.files[0]); };
    get('cancelBackup').onclick = clearBackup;
    get('restoreBackup').onclick = restoreBackup;
}
