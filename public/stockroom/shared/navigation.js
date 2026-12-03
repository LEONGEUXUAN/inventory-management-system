function get(id) {
    const element = document.getElementById(id);
    if (!element)
        throw new Error('Missing HTML element #' + id);
    return element;
}

function highlightNavigation(page, title) {
    for (const link of document.querySelectorAll('[data-nav]')) {
        const active = link.dataset.nav === page;
        link.classList.toggle('active', active);
        if (active) {
            const group = link.closest('details');
            if (group)
                group.open = true;
            link.setAttribute('aria-current', 'page');
        } else
            link.removeAttribute('aria-current');
    }
    get('breadcrumb').textContent = title;
}

function applyTheme(dark) {
    document.body.classList.toggle('dark', dark);
    get('themeButton').querySelector('span').textContent = dark ? 'Light mode' : 'Dark mode';
    const topTheme = get('topTheme');
    const action = dark ? 'Light mode' : 'Dark mode';
    topTheme.querySelector('span').textContent = action;
    topTheme.querySelector('use').setAttribute('href', '/stockroom/assets/icons.svg?v=2#' + (dark ? 'sun' : 'moon'));
    topTheme.setAttribute('aria-label', action);
    topTheme.setAttribute('title', 'Switch to ' + action.toLowerCase());
    const darkCheck = document.getElementById('darkCheck');
    if (darkCheck)
        darkCheck.checked = dark;
}

function changeTheme() {
    const dark = !document.body.classList.contains('dark');
    applyTheme(dark);
    try {
        localStorage.setItem('stockroom-theme', dark ? 'dark' : 'light');
    }
    catch (error) {
        console.warn('Theme could not be saved.');
    }
}

let toastTimer;

function showToast(message) {
    get('toast').textContent = message;
    get('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function() {
        get('toast').hidden = true;
    }, 2500);
}

// Keep all module views mounted so their search, layout and sidebar state survive navigation.
const pageTitles = {
    inventory: 'View Goods',
    planning: 'Warehouse Layout',
    users: 'User Management',
    suppliers: 'Supplier Management',
    transactions: 'Stock Transactions',
    reports: 'Reports & Analytics',
    feedback: 'Feedback',
    settings: 'Settings'
};
let currentPage = 'inventory';

function navigate(page) {
    if (warehouseWritePending)
        return;
    if (!isAdmin() && adminPages.includes(page)) {
        requireAdmin();
        return;
    }
    if (page === 'add') {
        navigate('inventory');
        openForm();
        return;
    }
    if (currentPage === 'planning' && page !== 'planning') {
        if (drag)
            cancelDrag();
        pendingRackAssignment = null;
        if (layoutEditing)
            toggleLayoutEdit();
        clearLayoutHistory();
    }
    closeDrawer();
    closeRackAssignment();
    for (const section of get('workspace').querySelectorAll('section.page')) {
        section.hidden = section.id !== (page === 'reports' ? 'transactions' : page);
    }
    currentPage = page;
    highlightNavigation(page, pageTitles[page]);
    if (page === 'inventory')
        displayGoods();
    if (page === 'planning')
        refreshRack();
    if (page === 'transactions' || page === 'reports')
        showTransactionPage(page);
    if (databaseSyncTimer !== null)
        scheduleDatabaseCheck();
}

// The workspace HTML is assembled at build time. No runtime fetch is needed.
function initializeModule(name, initialize) {
    try {
        initialize();
    } catch (error) {
        throw new Error(name + ': ' + error.message, { cause: error });
    }
}

function startApp() {
    try {
        initializeModule('Goods Management', initGoods);
        initializeModule('Warehouse Location', initWarehouse);
        initializeModule('Settings', initSettings);
        initializeModule('Permissions', initPermissions);
        for (const button of document.querySelectorAll('[data-nav]')) {
            button.onclick = function() {
                navigate(button.dataset.nav);
            };
        }
        navigate(new URLSearchParams(location.search).get('embed') === 'warehouse' ? 'planning' : 'inventory');
        const params = new URLSearchParams(location.search);
        if (params.get('resumeEdit') === '1') {
            // This is a UI preference, never authorization. Consume it once.
            const url = new URL(location.href);
            url.searchParams.delete('resumeEdit');
            history.replaceState(null, '', url.toString());
            if (currentPage === 'planning' && storageReady && selectedWarehouseId && isAdmin())
                toggleLayoutEdit();
        }
        const locate = params.get('locate');
        if (locate && currentPage === 'planning')
            locateGoodsOnMap(locate);
    } catch (error) {
        console.error('Stockroom startup error', error);
        const notice = document.createElement('p');
        notice.className = 'error';
        notice.setAttribute('role', 'alert');
        notice.textContent = 'Initialization error: ' + error.message + '. See F12 → Console for details.';
        get('workspace').prepend(notice);
    }
}

async function initializeApp() {
    const embed = new URLSearchParams(location.search).get('embed');
    if (!['goods', 'warehouse'].includes(embed)) {
        location.replace('/?route=goods');
        return;
    }
    try {
        stockroomUser = await readStockroomUser();
        if (!stockroomUser)
            return;
        currentRole = stockroomUser.Role;
    }
    catch (error) {
        get('workspace').textContent = error.message;
        return;
    }
    // Both embedded modules share the browser's saved Stockroom theme.
    try {
        applyTheme(localStorage.getItem('stockroom-theme') === 'dark');
    }
    catch (error) {
        applyTheme(false);
    }
    get('themeButton').onclick = changeTheme;
    get('topTheme').onclick = changeTheme;
    window.addEventListener('storage', event => {
        if (event.key === 'stockroom-theme' || event.key === null)
            applyTheme(event.newValue === 'dark');
    });
    try {
        await loadDatabase();
    } catch (e) {
        console.error(e);
    }
    startApp();
    initDatabaseSync();
    get('exportBackup').disabled = true;
    get('chooseBackup').disabled = true;
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeApp, { once: true });
} else {
    initializeApp();
}
