import { closeModal, escapeHtml, openModal, showToast } from "../core/ui.js";
import { getCachedUser, setSessionUser } from "../core/auth.js";

const users = [
  { id: "U001", username: "admin_leong", role: "Admin", status: "Active", transactions: 0 },
  { id: "U002", username: "User2026", role: "Staff", status: "Active", transactions: 0 },
  { id: "U003", username: "staff_wenta0", role: "Staff", status: "Inactive", transactions: 0 },
  { id: "U004", username: "staff_kar kit", role: "Staff", status: "Active", transactions: 142 }
];

const defaultAdmin = { id: "U001", username: "admin_leong", role: "Admin", status: "Active" };

function activeUser() {
  return getCachedUser() || defaultAdmin;
}

function initials(username) {
  return username.split(/\s|_/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
}

function userRow(user) {
  const isSelf = user.id === activeUser().id;
  const blocked = user.transactions > 0;
  const action = user.status === "Inactive"
    ? `<button class="action-link" data-user-action="activate" data-user-id="${user.id}">Activate</button>`
    : `<button class="action-link danger" data-user-action="deactivate" data-user-id="${user.id}" ${isSelf ? "disabled" : ""}>Deactivate</button>
       ${isSelf ? "<span class=\"inline-note\">Cannot deactivate own account</span>" : blocked ? "<span class=\"inline-note\">Has stock transactions</span>" : ""}`;

  return `<tr>
    <td>${user.id}</td>
    <td><span class="avatar ${user.role === "Admin" ? "admin" : ""}">${initials(user.username)}</span><span class="strong">${escapeHtml(user.username)}</span></td>
    <td><span class="role">${user.role}</span></td>
    <td><span class="status ${user.status === "Inactive" ? "inactive" : ""}">${user.status}</span></td>
    <td><div class="table-actions"><button class="action-link" data-user-action="edit" data-user-id="${user.id}">Edit</button>${action}</div></td>
  </tr>`;
}

function bindUserList(container) {
  const search = container.querySelector("#user-search");
  const roleFilter = container.querySelector("#user-role-filter");
  const statusFilter = container.querySelector("#user-status-filter");
  const body = container.querySelector("#user-table-body");

  function bindRowActions() {
    body.querySelectorAll("[data-user-action]").forEach((button) => {
      button.addEventListener("click", () => {
        const user = users.find((item) => item.id === button.dataset.userId);
        if (!user) return;
        if (button.dataset.userAction === "edit") renderEditUser(container, user.id);
        if (button.dataset.userAction === "activate") {
          user.status = "Active";
          refresh();
          showToast(`${user.username} is active again.`);
        }
        if (button.dataset.userAction === "deactivate") confirmDeactivateUser(container, user);
      });
    });
  }

  function refresh() {
    const term = search.value.toLowerCase().trim();
    const role = roleFilter.value;
    const status = statusFilter.value;
    const result = users.filter((user) => {
      const matchesText = !term || `${user.id} ${user.username} ${user.role}`.toLowerCase().includes(term);
      return matchesText && (!role || user.role === role) && (!status || user.status === status);
    });
    body.innerHTML = result.length ? result.map(userRow).join("") : `<tr><td colspan="5" class="empty-state">No users match the selected filters.</td></tr>`;
    bindRowActions();
  }

  [search, roleFilter, statusFilter].forEach((element) => element.addEventListener("input", refresh));
  document.getElementById("add-user-button")?.addEventListener("click", () => renderAddUser(container));
  bindRowActions();
}

export function renderUsers(container) {
  const me = activeUser();
  document.getElementById("topbar-actions").innerHTML = me.role === "Admin"
    ? `<button id="add-user-button" class="stock-button primary">Add user</button>`
    : "";

  const total = users.length;
  const active = users.filter((user) => user.status === "Active").length;
  const admins = users.filter((user) => user.role === "Admin").length;
  const inactive = total - active;

  container.innerHTML = `<div class="module-page">
    <div class="module-heading"><div><span class="access-badge">ADMIN ACCESS ONLY</span><span class="eyebrow" style="margin-left:10px;color:#687188;">01 / Directory</span></div></div>
    <div class="stats-grid">
      <div class="metric-card"><div class="metric-label">Total Users</div><div class="metric-value">${total}</div><div class="metric-note" style="color:#596477;">Registered accounts</div></div>
      <div class="metric-card"><div class="metric-label">Active Users</div><div class="metric-value">${active}</div><div class="metric-note">${Math.round((active / total) * 100)}% of directory</div></div>
      <div class="metric-card"><div class="metric-label">Admins</div><div class="metric-value">${admins}</div><div class="metric-note" style="color:#596477;">Full system control</div></div>
      <div class="metric-card"><div class="metric-label">Inactive Users</div><div class="metric-value">${inactive}</div><div class="metric-note" style="color:#596477;">Suspended access</div></div>
    </div>
    <div class="search-panel">
      <div class="search-control"><input id="user-search" placeholder="Search by UserID, username, or role..." /></div>
      <select id="user-role-filter"><option value="">All Roles</option><option>Admin</option><option>Staff</option></select>
      <select id="user-status-filter"><option value="">All Statuses</option><option>Active</option><option>Inactive</option></select>
    </div>
    <div class="table-card"><table class="data-table"><thead><tr><th>UserID</th><th>Username</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody id="user-table-body">${users.map(userRow).join("")}</tbody></table></div>
  </div>`;

  if (me.role !== "Admin") {
    openModal("Admin access required.", `<div class="confirm-icon" aria-hidden="true"></div><p class="modal-copy">Access to User Management is controlled by your assigned account role. No second password is required.</p><div class="subtle-card" style="margin-top:14px;">Current role: <strong>${me.role} · Restricted</strong></div><div class="modal-actions"><button id="back-profile" class="stock-button primary">Back to my profile</button></div>`);
    document.getElementById("back-profile")?.addEventListener("click", () => { closeModal(); window.appNavigate?.("profile"); });
  }

  bindUserList(container);
}

function renderAddUser(container) {
  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-users">Back to users</button>`;
  container.innerHTML = `<div class="module-page">
    <div class="module-heading"><div><span class="eyebrow">User Module /</span><strong style="margin-left:6px;">Add User</strong><h2>Add User</h2></div><span class="access-badge">Directory provisioning · Next ID: U005</span></div>
    <div class="form-shell">
      <form class="form-card" id="add-user-form">
        <h4>Account Credentials</h4><h3>User Profile &amp; Access</h3><p class="form-intro">Create a new operator or administrator account.</p>
        <div class="form-grid">
          <div><label class="form-label">UserID</label><input class="stock-input" value="U005" readonly /><div class="helper">Auto-generated sequential identifier (read-only).</div></div>
          <div><label class="form-label">Username <em>*</em></label><input class="stock-input" name="username" placeholder="e.g. ops_chen" required /><div class="helper">Must be unique across the directory.</div></div>
          <div><label class="form-label">Password <em>*</em></label><input class="stock-input" type="password" name="password" minlength="8" placeholder="Minimum 8 characters" required /></div>
          <div><label class="form-label">Confirm Password <em>*</em></label><input class="stock-input" type="password" name="confirm" placeholder="Re-enter password" required /></div>
          <div><label class="form-label">Role</label><select class="stock-select" name="role"><option>Staff</option><option>Admin</option></select><div class="helper">Admins manage system settings; Staff handle stock operations.</div></div>
          <div><label class="form-label">Status</label><select class="stock-select" name="status"><option>Active</option><option>Inactive</option></select><div class="helper">Active users can sign in immediately.</div></div>
        </div>
        <div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-add-user">Cancel</button><button class="stock-button primary" type="submit">Create user</button></div>
      </form>
      <aside class="side-card"><h3>Account summary</h3><div class="summary-card" style="margin-top:14px;"><div class="summary-user"><div class="summary-avatar">NU</div><div><strong id="summary-username">new_user</strong><small>U005 · Staff</small></div></div><div class="summary-row"><span>Inventory Read/Write</span><strong>Enabled</strong></div><div class="summary-row"><span>User Provisioning</span><span>Restricted</span></div></div><div class="subtle-card" style="margin-top:16px;"><strong>Workspace Directory</strong><div style="font-size:26px;font-weight:700;margin-top:8px;">${users.filter((u) => u.status === "Active").length} Active</div><small>1 Admin · ${users.filter((u) => u.role === "Staff").length} Staff</small></div></aside>
    </div>
  </div>`;
  document.getElementById("back-users").addEventListener("click", () => renderUsers(container));
  document.getElementById("cancel-add-user").addEventListener("click", () => renderUsers(container));
  const usernameInput = container.querySelector("[name=username]");
  usernameInput.addEventListener("input", () => { document.getElementById("summary-username").textContent = usernameInput.value || "new_user"; });
  container.querySelector("#add-user-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username")).trim();
    if (users.some((user) => user.username.toLowerCase() === username.toLowerCase())) return showToast("Username must be unique.");
    if (form.get("password") !== form.get("confirm")) return showToast("Passwords do not match.");
    users.push({ id: `U${String(users.length + 1).padStart(3, "0")}`, username, role: form.get("role"), status: form.get("status"), transactions: 0 });
    renderUsers(container);
    showToast("User successfully added.");
  });
}

function renderStaffProfileEdit(container, user) {
  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-profile">Back to profile</button>`;
  container.innerHTML = `<div class="profile-page module-page"><div class="profile-page-header"><div><span class="eyebrow">ACCOUNT / PROFILE</span><h2>Edit your profile</h2><p>Update your username or password. Role and status are managed by an administrator.</p></div></div><form class="profile-panel profile-edit-panel" id="staff-profile-form"><div class="form-grid"><div><label class="form-label">User ID</label><input class="stock-input" value="${user.id}" disabled /></div><div><label class="form-label">Role</label><input class="stock-input" value="${user.role}" disabled /></div><div><label class="form-label">Username <em>*</em></label><input class="stock-input" name="username" value="${escapeHtml(user.username)}" required /></div><div><label class="form-label">Account status</label><input class="stock-input" value="${user.status}" disabled /></div><div class="full"><label class="form-label">New password</label><input class="stock-input" name="password" type="password" placeholder="Leave blank to keep your current password" /></div></div><div class="profile-actions"><button type="button" class="stock-button secondary" id="cancel-staff-profile">Cancel</button><button class="stock-button primary" type="submit">Save profile</button></div></form></div>`;
  document.getElementById("back-profile").addEventListener("click", () => renderUserProfile(container));
  document.getElementById("cancel-staff-profile").addEventListener("click", () => renderUserProfile(container));
  document.getElementById("staff-profile-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const username = String(new FormData(event.currentTarget).get("username")).trim();
    if (!username) return showToast("Username is required.");
    user.username = username;
    setSessionUser({ ...activeUser(), username });
    renderUserProfile(container);
    showToast("Profile updated successfully.");
  });
}

function renderEditUser(container, id) {
  const me = activeUser();
  const user = users.find((item) => item.id === id) || me;
  if (!user) return renderUsers(container);
  if (me.role !== "Admin") return renderStaffProfileEdit(container, user);
  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-users">Back to users</button>`;
  container.innerHTML = `<div class="module-page">
    <div class="module-heading"><div><span class="eyebrow">User Module / Update Account</span><h2>Update User</h2></div><div class="access-badge">Target ID: ${user.id}</div></div>
    <div class="form-shell" style="grid-template-columns:1.1fr .9fr;">
      <form class="form-card" id="edit-user-form"><span class="access-badge">FULL ACCESS</span><h3 style="margin-top:10px;">A. Admin Full Edit</h3><p class="form-intro">Unrestricted account configuration for ${user.id} / ${escapeHtml(user.username)}.</p><div class="form-grid"><div><label class="form-label">User ID</label><input class="stock-input" value="${user.id}" readonly /></div><div><label class="form-label">Username</label><input class="stock-input" name="username" value="${escapeHtml(user.username)}" required /></div><div><label class="form-label">Role</label><select class="stock-select" name="role"><option ${user.role === "Admin" ? "selected" : ""}>Admin</option><option ${user.role === "Staff" ? "selected" : ""}>Staff</option></select></div><div><label class="form-label">Status</label><select class="stock-select" name="status"><option ${user.status === "Active" ? "selected" : ""}>Active</option><option ${user.status === "Inactive" ? "selected" : ""}>Inactive</option></select></div><div class="full"><label class="form-label">New Password <span>Optional</span></label><input class="stock-input" name="password" type="password" placeholder="Leave blank to keep current password" /></div></div><div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-edit-user">Cancel</button><button class="stock-button primary" type="submit">Save changes</button></div></form>
      <aside class="form-card" style="background:#f1f2f7;"><span class="access-badge" style="background:#ffe0d1;color:#91431e;">RESTRICTED</span><h3 style="margin-top:10px;">B. Staff Restricted Edit</h3><p class="form-intro">Self-service profile update for ${user.id} / ${escapeHtml(user.username)}.</p><div class="form-grid"><div><label class="form-label">User ID</label><input class="stock-input" value="${user.id}" disabled /></div><div><label class="form-label">Username</label><input class="stock-input" value="${escapeHtml(user.username)}" /></div><div><label class="form-label">Role</label><input class="stock-input" value="${user.role}" disabled /></div><div><label class="form-label">Status</label><input class="stock-input" value="${user.status}" disabled /></div><div class="full"><label class="form-label">New Password <span>Optional</span></label><input class="stock-input" type="password" placeholder="Enter new password" /></div></div><div class="form-actions"><button class="stock-button secondary">Cancel</button><button class="stock-button secondary">Save changes</button></div></aside>
    </div>
  </div>`;
  document.getElementById("back-users").addEventListener("click", () => renderUsers(container));
  document.getElementById("cancel-edit-user").addEventListener("click", () => renderUsers(container));
  container.querySelector("#edit-user-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username")).trim();
    if (!username) return showToast("Username is required.");
    if (users.some((item) => item.id !== id && item.username.toLowerCase() === username.toLowerCase())) return showToast("Username must be unique.");
    user.username = username;
    user.role = form.get("role");
    user.status = form.get("status");
    renderUsers(container);
    showToast(`User ${id} updated successfully.`);
  });
}

function confirmDeactivateUser(container, user) {
  const blocked = user.id === activeUser().id || user.transactions > 0;
  const reasons = [
    user.id === activeUser().id ? "Cannot deactivate own admin account." : "",
    user.transactions > 0 ? `User has ${user.transactions} existing stock transactions.` : ""
  ].filter(Boolean);
  openModal("Deactivate user?", `<div class="confirm-icon" aria-hidden="true"></div><p class="modal-copy">This will set <strong>${escapeHtml(user.username)}</strong>'s status to <strong>Inactive</strong>. Historical audit logs and records will be preserved.</p>${reasons.map((reason) => `<div class="modal-alert">${reason}</div>`).join("")}<div class="modal-actions"><button id="cancel-deactivate-user" class="stock-button secondary">Cancel</button><button id="confirm-deactivate-user" class="stock-button danger" ${blocked ? "disabled" : ""}>Confirm deactivation</button></div>`);
  document.getElementById("cancel-deactivate-user").addEventListener("click", closeModal);
  document.getElementById("confirm-deactivate-user").addEventListener("click", () => { user.status = "Inactive"; closeModal(); renderUsers(container); showToast(`${user.username} deactivated.`); });
}

export function renderUserProfile(container) {
  const user = activeUser();
  document.getElementById("topbar-actions").innerHTML = "";
  const scopeCopy = user.role === "Staff"
    ? "You can view and update your own profile details. Directory and system settings are managed by an administrator."
    : "You can manage directory accounts, role assignments, and inventory workspace settings.";
  container.innerHTML = `<div class="profile-page module-page"><div class="profile-page-header"><div><span class="eyebrow">ACCOUNT / PROFILE</span><h2>Account overview</h2><p>Review your identity, role, and access scope.</p></div><span class="profile-context">Personal workspace</span></div><div class="profile-layout"><section class="profile-panel profile-main-panel"><div class="profile-identity"><div class="profile-avatar-large">${initials(user.username)}</div><div class="profile-identity-copy"><h3>${escapeHtml(user.username)}</h3><p>${user.role} · User ID ${user.id}</p></div><span class="status">${user.status}</span></div><div class="profile-section-heading"><div><span>Account details</span><small>Directory information</small></div></div><dl class="profile-field-grid"><div><dt>User ID</dt><dd>${user.id}</dd></div><div><dt>Username</dt><dd>${escapeHtml(user.username)}</dd></div><div><dt>Role</dt><dd>${user.role}</dd></div><div><dt>Account status</dt><dd><span class="status">${user.status}</span></dd></div></dl><div class="profile-actions"><button class="stock-button danger" id="profile-signout">Sign out</button><button class="stock-button primary" id="profile-edit">Edit profile</button></div></section><aside class="profile-panel profile-side-panel"><div class="profile-side-head"><span class="profile-section-kicker">ACCESS SCOPE</span><span class="status">${user.status}</span></div><h3>${user.role} access</h3><p>${scopeCopy}</p><dl class="profile-summary-list"><div><dt>Role</dt><dd>${user.role}</dd></div><div><dt>Directory access</dt><dd>${user.role === "Admin" ? "Full access" : "Restricted"}</dd></div><div><dt>Workspace</dt><dd>stockroom.</dd></div></dl><div class="profile-note">Changes to permissions and account status are recorded in the audit trail.</div></aside></div></div>`;
  document.getElementById("profile-edit").addEventListener("click", () => renderEditUser(container, user.id));
  document.getElementById("profile-signout").addEventListener("click", () => document.getElementById("logout-btn").click());
}
