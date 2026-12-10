// The Stockroom workspace shares the main IMS session. Legacy isAdmin() means
// management access here (Admin OR Manager), not account administration.
let currentRole = 'Staff';
let stockroomUser = null;

function isSystemAdmin() {
    return currentRole === 'Admin';
}

function isAdmin() {
    return ['Admin', 'Manager'].includes(currentRole);
}

function requireAdmin() {
    if (isAdmin())
        return true;
    showToast('Manager or Admin permission required.');
    return false;
}
const adminPages = ['add', 'users', 'suppliers', 'transactions', 'reports', 'feedback'];

async function readStockroomUser() {
    const response = await fetch('/api/auth/me', { cache: 'no-store' });
    if (response.status === 401) {
        window.top.location.replace('/login.html');
        return null;
    }
    if (!response.ok)
        throw new Error('Unable to verify account permissions.');
    const user = (await response.json()).user;
    return user ? {UserID: user.id, Username: user.username, Role: user.role, Status: user.status} : null;
}

function initPermissions() {
    currentRole = stockroomUser?.Role || 'Staff';
    document.body.classList.toggle('staff-role', !isAdmin());
    document.body.classList.toggle('system-admin-role', isSystemAdmin());
    get('profileName').textContent = stockroomUser?.Username || 'Staff';
    get('profileAvatar').textContent = (stockroomUser?.Username || 'S').slice(0, 1).toUpperCase();
    get('profileRole').textContent = currentRole;
    get('sessionRole').textContent = currentRole;
    displayGoods();
    renderLayout();
    // Normally the main shell refreshes identity. Also protect a directly opened iframe.
    let pending = false;
    setInterval(async () => {
        if (pending)
            return;
        pending = true;
        try {
            const fresh = await readStockroomUser();
            if (fresh && (fresh.Role !== currentRole || fresh.UserID !== stockroomUser?.UserID))
                window.top.location.reload();
        } catch (e) {
            console.warn(e.message);
        }
        finally {
            pending = false;
        }
    }, 5000);
}
