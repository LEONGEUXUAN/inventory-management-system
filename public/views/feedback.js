// Feedback module: add, view, update, approve/deny and delete feedback (administrator only).
// Data lives in MySQL; every change goes through the /api/feedback endpoints.
let feedbackList = [];
let feedbackReady = false;
let feedbackView = 'cards';
let selectedFeedbackID = null;
let editingFeedback = false;
let feedbackSignature = '';
let feedbackLoading = null;
let feedbackSaving = false;

const pad2 = n => String(n).padStart(2, '0');
function feedbackDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Unknown';
    return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
// Reuse the goods status colours: green = approved, amber = pending, red = denied.
function feedbackStatusClass(status) {
    return status === 'Approved' ? '' : status === 'Denied' ? 'low' : 'warning';
}
function feedbackDrawerOpen() {
    return !get('fbOverlay').hidden;
}

// 1. Load from the server
async function loadFeedback({background = false} = {}) {
    if (!isAdmin()) return false;
    if (feedbackLoading) return feedbackLoading;
    feedbackLoading = (async () => {
        try {
            const data = await apiRequest('/api/feedback');
            if (!Array.isArray(data)) throw new Error('Invalid server response.');
            // An editor may have opened while the request was in flight; do not disturb it.
            if (background && feedbackDrawerOpen()) return false;
            const key = JSON.stringify(data.map(f => [f.id, f.version]));
            const changed = key !== feedbackSignature || !feedbackReady;
            feedbackList = data;
            feedbackSignature = key;
            feedbackReady = true;
            get('fbWarning').hidden = true;
            get('fbAddButton').disabled = false;
            if (changed) displayFeedback();
            return true;
        } catch (e) {
            feedbackReady = false;
            get('fbWarning').textContent = (feedbackList.length ? 'Showing last loaded feedback, read-only. ' : '') + e.message;
            get('fbWarning').hidden = false;
            get('fbAddButton').disabled = true;
            if (!background) displayFeedback();
            return false;
        } finally {
            feedbackLoading = null;
        }
    })();
    return feedbackLoading;
}
// After a save or delete, always fetch fresh data even if a poll was already running.
async function reloadFeedback() {
    if (feedbackLoading) await feedbackLoading;
    feedbackSignature = '';
    return loadFeedback();
}

// 2. Display, search and totals
function updateFeedbackStatistics() {
    const count = status => feedbackList.filter(f => f.status === status).length;
    get('fbTotal').textContent = feedbackList.length;
    get('fbPending').textContent = count('Pending');
    get('fbApproved').textContent = count('Approved');
    get('fbDenied').textContent = count('Denied');
}

function displayFeedback() {
    const search = get('fbSearch').value.trim().toLowerCase();
    const filter = get('fbFilter').value;
    const container = get('fbList');
    const tableBody = get('fbTableBody');
    container.replaceChildren();
    tableBody.replaceChildren();
    container.hidden = feedbackView === 'table';
    get('fbTableWrap').hidden = feedbackView !== 'table';
    let count = 0;
    for (const item of feedbackList) {
        if (filter !== 'all' && item.status !== filter) continue;
        const keywords = (item.id + ' ' + item.submittedBy + ' ' + item.description + ' ' + item.status).toLowerCase();
        if (!keywords.includes(search)) continue;
        if (feedbackView === 'table') tableBody.appendChild(createFeedbackRow(item));
        else container.appendChild(createFeedbackCard(item));
        count++;
    }
    get('fbCount').textContent = count + ' feedback found';
    if (count === 0) {
        const message = feedbackReady ? 'No feedback found.' : 'Feedback is not loaded.';
        if (feedbackView === 'table') {
            const cell = tableBody.insertRow().insertCell();
            cell.colSpan = isAdmin() ? 6 : 5;
            cell.textContent = message;
        } else container.textContent = message;
    }
    updateFeedbackStatistics();
}

function createFeedbackCard(item) {
    // Built with DOM methods and textContent, so feedback text is never parsed as HTML.
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'good feedback-card';
    const body = document.createElement('div');
    body.className = 'good-body';
    const head = document.createElement('div');
    head.className = 'feedback-head';
    const id = document.createElement('span');
    id.className = 'muted';
    id.textContent = item.id;
    const status = document.createElement('span');
    status.className = 'status ' + feedbackStatusClass(item.status);
    status.textContent = '● ' + item.status;
    head.append(id, status);
    const text = document.createElement('p');
    text.className = 'feedback-text';
    text.textContent = item.description;
    const foot = document.createElement('div');
    foot.className = 'good-foot';
    const name = document.createElement('b');
    name.className = 'feedback-name';
    name.textContent = item.submittedBy;
    const date = document.createElement('small');
    date.className = 'muted';
    date.textContent = feedbackDate(item.submittedAt);
    foot.append(name, date);
    body.append(head, text, foot);
    card.appendChild(body);
    card.onclick = function() { viewFeedback(item.id); };
    return card;
}

function createFeedbackRow(item) {
    const row = document.createElement('tr');
    const values = [item.id, item.submittedBy, item.description, feedbackDate(item.submittedAt), item.status];
    for (let i = 0; i < values.length; i++) {
        const cell = row.insertCell();
        if (i === 0) {
            const button = document.createElement('button');
            button.type = 'button'; button.className = 'rack-name'; button.textContent = item.id;
            button.onclick = function() { viewFeedback(item.id); };
            cell.appendChild(button);
        } else cell.textContent = values[i];
        if (i === 2) cell.className = 'feedback-cell';
        if (i === 4) cell.className = 'status ' + feedbackStatusClass(item.status);
    }
    if (!isAdmin()) return row;
    const action = row.insertCell();
    const edit = document.createElement('button');
    edit.type = 'button'; edit.className = 'table-edit'; edit.textContent = 'Update';
    edit.disabled = !feedbackReady;
    edit.onclick = function() { openFeedbackForm(feedbackList.find(f => f.id === item.id)); };
    action.appendChild(edit);
    return row;
}

// 3. Add / update form
function updateFeedbackCount() {
    get('fbDescCount').textContent = get('fbDescription').value.length + ' / 255';
}

function openFeedbackForm(item) {
    if (item && !requireAdmin()) return; // only administrators can update existing feedback
    if (isAdmin() && !feedbackReady) { showToast('Feedback is unavailable. Refresh first.'); return; }
    get('fbForm').reset();
    get('fbFormError').textContent = '';
    get('fbSave').disabled = false;
    editingFeedback = Boolean(item);
    selectedFeedbackID = editingFeedback ? item.id : null;
    get('fbDrawerTitle').textContent = editingFeedback ? 'Update feedback' : 'Add feedback';
    get('fbSave').textContent = editingFeedback ? 'Save changes' : 'Add feedback';
    get('fbID').value = editingFeedback ? item.id : 'Assigned on save';
    get('fbDateLabel').hidden = !editingFeedback;
    get('fbSubmitted').value = editingFeedback ? feedbackDate(item.submittedAt) : '';
    get('fbSubmittedBy').value = editingFeedback ? item.submittedBy : '';
    get('fbDescription').value = editingFeedback ? item.description : '';
    get('fbStatus').value = editingFeedback ? item.status : 'Pending';
    updateFeedbackCount();
    get('fbDetailPanel').hidden = true;
    get('fbForm').hidden = false;
    get('fbOverlay').hidden = false;
    get('fbSubmittedBy').focus({preventScroll: true});
}

function closeFeedbackDrawer() {
    const overlay = document.getElementById('fbOverlay');
    if (overlay) overlay.hidden = true;
}

async function submitFeedback(event) {
    event.preventDefault();
    if (feedbackSaving || (editingFeedback && !requireAdmin()) || (isAdmin() && !feedbackReady)) return;
    const submittedBy = get('fbSubmittedBy').value.trim();
    const description = get('fbDescription').value.trim();
    const status = isAdmin() ? get('fbStatus').value : 'Pending'; // staff submissions always start as Pending
    if (!submittedBy) { get('fbFormError').textContent = 'Enter who submitted the feedback.'; return; }
    if (!description) { get('fbFormError').textContent = 'Enter a description.'; return; }
    if (description.length > 255) { get('fbFormError').textContent = 'The description can be at most 255 characters.'; return; }
    const previous = editingFeedback ? feedbackList.find(f => f.id === selectedFeedbackID) : null;
    if (editingFeedback && !previous) { get('fbFormError').textContent = 'This feedback no longer exists. Close the form and refresh.'; return; }
    const wasEditing = editingFeedback;
    feedbackSaving = true;
    get('fbSave').disabled = true;
    let saved;
    try {
        saved = await apiRequest(wasEditing ? '/api/feedback/' + encodeURIComponent(previous.id) : '/api/feedback',
            wasEditing ? 'PUT' : 'POST', {submittedBy, description, status, version: previous?.version});
    } catch (e) {
        get('fbFormError').textContent = e.message;
        return;
    } finally {
        feedbackSaving = false;
        get('fbSave').disabled = false;
    }
    if (!isAdmin()) { closeFeedbackDrawer(); showToast('Feedback submitted. Thank you.'); return; }
    const refreshed = await reloadFeedback();
    closeFeedbackDrawer();
    if (!refreshed) { showToast('Saved to MySQL. Refresh required.'); return; }
    if (!wasEditing) { get('fbSearch').value = ''; get('fbFilter').value = 'all'; displayFeedback(); }
    showToast(wasEditing ? 'Feedback updated.' : saved.id + ' added successfully.');
}

// 4. View, approve / deny and delete
function viewFeedback(id) {
    const item = feedbackList.find(f => f.id === id);
    if (!item) return;
    selectedFeedbackID = id;
    get('fbDrawerTitle').textContent = item.id;
    const fields = get('fbDetailFields');
    fields.replaceChildren();
    const details = [['Feedback ID', item.id], ['Submitted by', item.submittedBy], ['Submitted', feedbackDate(item.submittedAt)], ['Status', item.status]];
    for (const pair of details) {
        const row = document.createElement('div');
        row.className = 'detail-row';
        const label = document.createElement('span');
        label.className = 'muted';
        label.textContent = pair[0];
        const value = document.createElement('b');
        value.textContent = pair[1];
        if (pair[0] === 'Status') value.className = 'status ' + feedbackStatusClass(item.status);
        row.append(label, value);
        fields.appendChild(row);
    }
    const block = document.createElement('div');
    block.className = 'feedback-description';
    const label = document.createElement('span');
    label.className = 'muted';
    label.textContent = 'Description';
    const text = document.createElement('p');
    text.textContent = item.description;
    block.append(label, text);
    fields.appendChild(block);
    get('fbApprove').disabled = !feedbackReady || item.status === 'Approved';
    get('fbDeny').disabled = !feedbackReady || item.status === 'Denied';
    get('fbEdit').disabled = !feedbackReady;
    get('fbDelete').disabled = !feedbackReady;
    get('fbDetailError').textContent = '';
    get('fbForm').hidden = true;
    get('fbDetailPanel').hidden = false;
    get('fbOverlay').hidden = false;
}

async function setFeedbackStatus(status) {
    if (!requireAdmin() || feedbackSaving || !feedbackReady) return;
    const item = feedbackList.find(f => f.id === selectedFeedbackID);
    if (!item || item.status === status) return;
    feedbackSaving = true;
    get('fbApprove').disabled = true;
    get('fbDeny').disabled = true;
    try {
        await apiRequest('/api/feedback/' + encodeURIComponent(item.id), 'PUT',
            {submittedBy: item.submittedBy, description: item.description, status, version: item.version});
    } catch (e) {
        feedbackSaving = false;
        viewFeedback(item.id); // restores the buttons, then show the error
        get('fbDetailError').textContent = e.message;
        return;
    }
    feedbackSaving = false;
    if (!await reloadFeedback()) { closeFeedbackDrawer(); showToast('Saved to MySQL. Refresh required.'); return; }
    viewFeedback(item.id);
    showToast('Feedback ' + status.toLowerCase() + '.');
}

async function deleteFeedback() {
    if (!requireAdmin() || feedbackSaving || !feedbackReady) return;
    const item = feedbackList.find(f => f.id === selectedFeedbackID);
    if (!item) return;
    if (!confirm('Delete feedback ' + item.id + '? This cannot be undone.')) return;
    feedbackSaving = true;
    get('fbDelete').disabled = true;
    try {
        await apiRequest('/api/feedback/' + encodeURIComponent(item.id), 'DELETE', {version: item.version});
    } catch (e) {
        get('fbDetailError').textContent = e.message;
        get('fbDelete').disabled = false;
        feedbackSaving = false;
        return;
    }
    feedbackSaving = false;
    const refreshed = await reloadFeedback();
    closeFeedbackDrawer();
    showToast(refreshed ? 'Feedback deleted.' : 'Deleted in MySQL. Refresh required.');
}

function setFeedbackView(view) {
    feedbackView = view;
    get('fbGridButton').setAttribute('aria-pressed', String(view === 'cards'));
    get('fbTableButton').setAttribute('aria-pressed', String(view === 'table'));
    displayFeedback();
}

// Staff can only submit feedback; administrators manage it. Called on page open and on role change.
function applyFeedbackRole() {
    const admin = isAdmin();
    get('feedbackTitle').textContent = admin ? 'Feedback' : 'Submit feedback';
    get('fbSubtitle').textContent = admin ? 'Record, review and manage system feedback.' : 'Tell us what works and what could be better. Administrators review all feedback.';
    get('fbAddLabel').textContent = admin ? 'Add feedback' : 'Submit feedback';
    get('fbAddButton').disabled = admin && !feedbackReady;
    if (!admin) {
        // Never keep feedback records in the page once the administrator signs out.
        closeFeedbackDrawer();
        feedbackList = []; feedbackSignature = ''; feedbackReady = false;
        get('fbWarning').hidden = true;
        displayFeedback();
    } else if (currentPage === 'feedback') void loadFeedback();
}

// Connect controls once, after the module HTML is loaded.
function initFeedback() {
    get('fbAddButton').onclick = function() { openFeedbackForm(); };
    get('fbRefresh').onclick = async function() {
        get('fbRefresh').disabled = true;
        await reloadFeedback();
        get('fbRefresh').disabled = false;
    };
    get('fbSearch').oninput = displayFeedback;
    get('fbFilter').onchange = displayFeedback;
    get('fbGridButton').onclick = function() { setFeedbackView('cards'); };
    get('fbTableButton').onclick = function() { setFeedbackView('table'); };
    get('fbDescription').oninput = updateFeedbackCount;
    get('fbForm').onsubmit = submitFeedback;
    get('fbClose').onclick = closeFeedbackDrawer;
    get('fbCancel').onclick = closeFeedbackDrawer;
    get('fbOverlay').onclick = function(event) { if (event.target === get('fbOverlay')) closeFeedbackDrawer(); };
    document.addEventListener('keydown', function(event) { if (event.key === 'Escape') closeFeedbackDrawer(); });
    get('fbEdit').onclick = function() {
        const item = feedbackList.find(f => f.id === selectedFeedbackID);
        if (item) openFeedbackForm(item);
    };
    get('fbDelete').onclick = deleteFeedback;
    get('fbApprove').onclick = function() { setFeedbackStatus('Approved'); };
    get('fbDeny').onclick = function() { setFeedbackStatus('Denied'); };
    // Quiet auto-refresh while the Feedback page is open and no editor is showing.
    setInterval(function() {
        if (currentPage === 'feedback' && isAdmin() && !document.hidden && !feedbackDrawerOpen() && !feedbackSaving) {
            void loadFeedback({background: true});
        }
    }, 5000);
    displayFeedback();
}
