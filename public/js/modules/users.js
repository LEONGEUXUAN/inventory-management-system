import { api } from "../core/api.js";
import { getCachedUser, getUserInitials, setSessionUser } from "../core/auth.js";
import { closeModal, escapeHtml, openModal, setInlineError, showToast } from "../core/ui.js";

function activeUser() {
  return getCachedUser() || { id: "", username: "", role: "Staff", status: "Inactive" };
}

function userRow(user) {
  const me = activeUser();
  const isSelf = user.id === me.id;
  const hasTransactions = Number(user.transactionCount || 0) > 0;
  const action = user.status === "Inactive"
    ? `<button class="action-link" data-user-action="activate" data-user-id="${escapeHtml(user.id)}">Activate</button>`
    : `<button class="action-link danger" data-user-action="deactivate" data-user-id="${escapeHtml(user.id)}" ${isSelf ? "disabled" : ""}>Deactivate</button>
       ${isSelf ? "<span class=\"inline-note\">Cannot deactivate own account</span>" : hasTransactions ? "<span class=\"inline-note\">Has stock transactions</span>" : ""}`;

  return `<tr>
    <td>${escapeHtml(user.id)}</td>
    <td><span class="avatar ${user.role === "Admin" ? "admin" : ""}">${getUserInitials(user.username)}</span><span class="strong">${escapeHtml(user.username)}</span></td>
    <td><span class="role">${escapeHtml(user.role)}</span></td>
    <td><span class="status ${user.status === "Inactive" ? "inactive" : ""}">${escapeHtml(user.status)}</span></td>
    <td><div class="table-actions"><button class="action-link" data-user-action="edit" data-user-id="${escapeHtml(user.id)}">Edit</button>${action}</div></td>
  </tr>`;
}

function renderError(container, message) {
  container.innerHTML = `<div class="module-page"><div class="error-text" role="alert">${escapeHtml(message)}</div></div>`;
  showToast(message, "error");
}

async function fetchUsers() {
  const response = await api.get("/api/users");
  return response.data || [];
}

function bindUserList(container, users) {
  const search = container.querySelector("#user-search");
  const roleFilter = container.querySelector("#user-role-filter");
  const statusFilter = container.querySelector("#user-status-filter");
  const body = container.querySelector("#user-table-body");

  function refresh() {
    const term = search.value.toLowerCase().trim();
    const role = roleFilter.value;
    const status = statusFilter.value;
    const result = users.filter((user) => {
      const text = `${user.id} ${user.username} ${user.role}`.toLowerCase();
      return (!term || text.includes(term)) && (!role || user.role === role) && (!status || user.status === status);
    });
    body.innerHTML = result.length
      ? result.map(userRow).join("")
      : `<tr><td colspan="5" class="empty-state">No users match the selected filters.</td></tr>`;
    bindRowActions();
  }

  function bindRowActions() {
    body.querySelectorAll("[data-user-action]").forEach((button) => {
      button.addEventListener("click", async () => {
        const user = users.find((item) => item.id === button.dataset.userId);
        if (!user) return;
        if (button.dataset.userAction === "edit") return renderEditUser(container, user.id);
        try {
          if (button.dataset.userAction === "activate") {
            await api.put(`/api/users/${encodeURIComponent(user.id)}`, { status: "Active" });
            showToast(`${user.username} is active again.`);
            return renderUsers(container);
          }
          if (button.dataset.userAction === "deactivate") return confirmDeactivateUser(container, user);
        } catch (error) {
          showToast(error.message, "error");
        }
      });
    });
  }

  [search, roleFilter, statusFilter].forEach((element) => element.addEventListener("input", refresh));
  document.getElementById("add-user-button")?.addEventListener("click", () => renderAddUser(container));
  bindRowActions();
}

export async function renderUsers(container) {
  const me = activeUser();
  document.getElementById("topbar-actions").innerHTML = me.role === "Admin"
    ? `<button id="add-user-button" class="stock-button primary">Add user</button>`
    : "";
  container.innerHTML = `<div class="module-page"><p class="helper">Loading users…</p></div>`;

  try {
    const users = await fetchUsers();
    if (me.role !== "Admin") {
      container.innerHTML = `<div class="module-page"><div class="error-text" role="alert">User directory access is restricted to administrators.</div></div>`;
      return;
    }

    const total = users.length;
    const active = users.filter((user) => user.status === "Active").length;
    const admins = users.filter((user) => user.role === "Admin").length;
    const inactive = total - active;
    container.innerHTML = `<div class="module-page">
      <div class="module-heading"><div><span class="access-badge">ADMIN ACCESS ONLY</span><span class="eyebrow" style="margin-left:10px;color:#687188;">01 / Directory</span></div></div>
      <div class="stats-grid">
        <div class="metric-card"><div class="metric-label">Total Users</div><div class="metric-value">${total}</div><div class="metric-note" style="color:#596477;">Registered accounts</div></div>
        <div class="metric-card"><div class="metric-label">Active Users</div><div class="metric-value">${active}</div><div class="metric-note">${total ? Math.round((active / total) * 100) : 0}% of directory</div></div>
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
    bindUserList(container, users);
  } catch (error) {
    renderError(container, error.message || "Unable to load users.");
  }
}

function renderAddUser(container) {
  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-users">Back to users</button>`;
  container.innerHTML = `<div class="module-page">
    <div class="module-heading"><div><span class="eyebrow">User Module /</span><strong style="margin-left:6px;">Add User</strong><h2>Add User</h2></div><span class="access-badge">ID generated by server</span></div>
    <form class="form-card" id="add-user-form">
      <h4>Account Credentials</h4><h3>User Profile &amp; Access</h3><p class="form-intro">Create a new operator or administrator account.</p>
      <div class="form-grid">
        <div><label class="form-label">Username <em>*</em></label><input class="stock-input" name="username" maxlength="50" required /></div>
        <div><label class="form-label">Role <em>*</em></label><select class="stock-select" name="role" required><option value="Staff">Staff</option><option value="Admin">Admin</option></select></div>
        <div><label class="form-label">Password <em>*</em></label><input class="stock-input" type="password" name="password" minlength="8" required /></div>
        <div><label class="form-label">Confirm Password <em>*</em></label><input class="stock-input" type="password" name="confirm" minlength="8" required /></div>
        <div><label class="form-label">Status <em>*</em></label><select class="stock-select" name="status" required><option value="Active">Active</option><option value="Inactive">Inactive</option></select></div>
      </div>
      <div class="error-text" id="user-form-error" role="alert" aria-live="assertive" hidden></div>
      <div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-add-user">Cancel</button><button class="stock-button primary" type="submit">Create user</button></div>
    </form>
  </div>`;
  document.getElementById("back-users").addEventListener("click", () => renderUsers(container));
  document.getElementById("cancel-add-user").addEventListener("click", () => renderUsers(container));
  container.querySelector("#add-user-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const errorBox = form.querySelector("#user-form-error");
    setInlineError(errorBox, "");
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    if (data.get("password") !== data.get("confirm")) {
      const message = "Passwords do not match.";
      setInlineError(errorBox, message);
      showToast(message, "error");
      return;
    }
    try {
      await api.post("/api/users", {
        username: String(data.get("username")).trim(),
        password: data.get("password"),
        role: data.get("role"),
        status: data.get("status")
      });
      showToast("User successfully added.");
      await renderUsers(container);
    } catch (error) {
      setInlineError(errorBox, error.message);
      showToast(error.message, "error");
    }
  });
}

async function renderEditUser(container, id) {
  const me = activeUser();
  if (me.role !== "Admin" && me.id !== id) {
    showToast("Staff may only update their own profile.", "error");
    return;
  }

  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-users">Back</button>`;
  container.innerHTML = `<div class="module-page"><p class="helper">Loading profile…</p></div>`;
  try {
    const response = await api.get(`/api/users/${encodeURIComponent(id)}`);
    const user = response.data;
    const isAdmin = me.role === "Admin";
    container.innerHTML = `<div class="module-page">
      <div class="module-heading"><div><span class="eyebrow">ACCOUNT / PROFILE</span><h2>${isAdmin ? "Update User" : "Edit your profile"}</h2><p>${isAdmin ? "Administrators may update account access." : "Role and status are managed by an administrator."}</p></div></div>
      <form class="form-card" id="edit-user-form">
        <div class="form-grid">
          <div><label class="form-label">User ID</label><input class="stock-input" value="${escapeHtml(user.id)}" readonly /></div>
          <div><label class="form-label">Username <em>*</em></label><input class="stock-input" name="username" value="${escapeHtml(user.username)}" maxlength="50" required /></div>
          ${isAdmin ? `<div><label class="form-label">Role <em>*</em></label><select class="stock-select" name="role" required><option ${user.role === "Staff" ? "selected" : ""}>Staff</option><option ${user.role === "Admin" ? "selected" : ""}>Admin</option></select></div><div><label class="form-label">Status <em>*</em></label><select class="stock-select" name="status" required><option ${user.status === "Active" ? "selected" : ""}>Active</option><option ${user.status === "Inactive" ? "selected" : ""}>Inactive</option></select></div>` : `<div><label class="form-label">Role</label><input class="stock-input" value="${escapeHtml(user.role)}" readonly /></div><div><label class="form-label">Account status</label><input class="stock-input" value="${escapeHtml(user.status)}" readonly /></div>`}
          <div class="full"><label class="form-label">New password</label><input class="stock-input" name="password" type="password" minlength="8" placeholder="Leave blank to keep the current password" /></div>
        </div>
        <div class="error-text" id="user-form-error" role="alert" aria-live="assertive" hidden></div>
        <div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-edit-user">Cancel</button><button class="stock-button primary" type="submit">Save changes</button></div>
      </form>
    </div>`;
    document.getElementById("back-users").addEventListener("click", () => renderUsers(container));
    document.getElementById("cancel-edit-user").addEventListener("click", () => isAdmin ? renderUsers(container) : renderUserProfile(container));
    container.querySelector("#edit-user-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const errorBox = form.querySelector("#user-form-error");
      setInlineError(errorBox, "");
      if (!form.reportValidity()) return;
      const data = new FormData(form);
      const payload = { username: String(data.get("username")).trim() };
      if (data.get("password")) payload.password = data.get("password");
      if (isAdmin) {
        payload.role = data.get("role");
        payload.status = data.get("status");
      }
      try {
        const updated = await api.put(`/api/users/${encodeURIComponent(id)}`, payload);
        if (id === me.id) setSessionUser({ ...me, ...updated.data });
        showToast("Profile updated successfully.");
        return isAdmin ? renderUsers(container) : renderUserProfile(container);
      } catch (error) {
        setInlineError(errorBox, error.message);
        showToast(error.message, "error");
      }
    });
  } catch (error) {
    renderError(container, error.message || "Unable to load this profile.");
  }
}

function confirmDeactivateUser(container, user) {
  const hasTransactions = Number(user.transactionCount || 0) > 0;
  const blocked = user.id === activeUser().id || hasTransactions;
  const reasons = [
    user.id === activeUser().id ? "Cannot deactivate your own account." : "",
    hasTransactions ? "User has existing stock transactions." : ""
  ].filter(Boolean);
  openModal("Deactivate user?", `<div class="confirm-icon" aria-hidden="true"></div><p class="modal-copy">This will set <strong>${escapeHtml(user.username)}</strong>'s status to <strong>Inactive</strong>.</p>${reasons.map((reason) => `<div class="modal-alert" role="alert">${escapeHtml(reason)}</div>`).join("")}<div class="modal-actions"><button id="cancel-deactivate-user" class="stock-button secondary">Cancel</button><button id="confirm-deactivate-user" class="stock-button danger" ${blocked ? "disabled" : ""}>Confirm deactivation</button></div>`);
  document.getElementById("cancel-deactivate-user").addEventListener("click", closeModal);
  document.getElementById("confirm-deactivate-user").addEventListener("click", async () => {
    try {
      await api.del(`/api/users/${encodeURIComponent(user.id)}`);
      closeModal();
      showToast(`${user.username} deactivated.`);
      await renderUsers(container);
    } catch (error) {
      showToast(error.message, "error");
    }
  });
}

export async function renderUserProfile(container) {
  const me = activeUser();
  if (!me.id) return renderError(container, "No active session was found.");
  container.innerHTML = `<div class="module-page"><p class="helper">Loading profile…</p></div>`;
  try {
    const response = await api.get(`/api/users/${encodeURIComponent(me.id)}`);
    const user = response.data;
    setSessionUser({ ...me, ...user });
    document.getElementById("topbar-actions").innerHTML = "";
    const scopeCopy = user.role === "Staff"
      ? "You can view and update your own profile details. Directory and system settings are managed by an administrator."
      : "You can manage directory accounts, role assignments, and inventory workspace settings.";
    container.innerHTML = `<div class="profile-page module-page"><div class="profile-page-header"><div><span class="eyebrow">ACCOUNT / PROFILE</span><h2>Account overview</h2><p>Review your identity, role, and access scope.</p></div><span class="profile-context">Personal workspace</span></div><div class="profile-layout"><section class="profile-panel profile-main-panel"><div class="profile-identity"><div class="profile-avatar-large">${getUserInitials(user.username)}</div><div class="profile-identity-copy"><h3>${escapeHtml(user.username)}</h3><p>${escapeHtml(user.role)} · User ID ${escapeHtml(user.id)}</p></div><span class="status">${escapeHtml(user.status)}</span></div><div class="profile-section-heading"><div><span>Account details</span><small>Directory information</small></div></div><dl class="profile-field-grid"><div><dt>User ID</dt><dd>${escapeHtml(user.id)}</dd></div><div><dt>Username</dt><dd>${escapeHtml(user.username)}</dd></div><div><dt>Role</dt><dd>${escapeHtml(user.role)}</dd></div><div><dt>Account status</dt><dd><span class="status">${escapeHtml(user.status)}</span></dd></div></dl><div class="profile-actions"><button class="stock-button danger" id="profile-signout">Sign out</button><button class="stock-button primary" id="profile-edit">Edit profile</button></div></section><aside class="profile-panel profile-side-panel"><div class="profile-side-head"><span class="profile-section-kicker">ACCESS SCOPE</span><span class="status">${escapeHtml(user.status)}</span></div><h3>${escapeHtml(user.role)} access</h3><p>${scopeCopy}</p><dl class="profile-summary-list"><div><dt>Role</dt><dd>${escapeHtml(user.role)}</dd></div><div><dt>Directory access</dt><dd>${user.role === "Admin" ? "Full access" : "Restricted"}</dd></div><div><dt>Workspace</dt><dd>stockroom.</dd></div></dl><div class="profile-note">Changes to permissions and account status are recorded in the audit trail.</div></aside></div></div>`;
    document.getElementById("profile-edit").addEventListener("click", () => renderEditUser(container, user.id));
    document.getElementById("profile-signout").addEventListener("click", () => document.getElementById("logout-btn").click());
  } catch (error) {
    renderError(container, error.message || "Unable to load your profile.");
  }
}
