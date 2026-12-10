import { api, closeModal, escapeHtml, getCachedUser, getUserInitials, openModal, renderError, setInlineError, setSessionUser, showToast } from "../utils.js";

function setBreadcrumb(title, subview) {
  window.setWorkspaceBreadcrumb?.(title, subview);
}

function activeUser() {
  return getCachedUser() || { id: "", username: "", role: "Staff", status: "Inactive" };
}

function passwordError(password) {
  return password.length < 8 || new TextEncoder().encode(password).length > 72
    ? "Password must be at least 8 characters and at most 72 UTF-8 bytes."
    : "";
}

function userRow(user) {
  const action = user.status === "Inactive"
    ? `<button class="action-link" data-user-action="activate" data-user-id="${escapeHtml(user.id)}">Activate</button>`
    : `<button class="action-link danger" data-user-action="deactivate" data-user-id="${escapeHtml(user.id)}">Deactivate</button>`;

  return `<tr>
    <td>${escapeHtml(user.id)}</td>
    <td><span class="avatar ${user.role === "Admin" ? "admin" : ""}">${getUserInitials(user.username)}</span><span class="strong">${escapeHtml(user.username)}</span></td>
    <td><span class="role">${escapeHtml(user.role)}</span></td>
    <td><span class="status ${user.status === "Inactive" ? "inactive" : ""}">${escapeHtml(user.status)}</span></td>
    <td><div class="table-actions"><button class="action-link" data-user-action="edit" data-user-id="${escapeHtml(user.id)}">Edit</button>${action}</div></td>
  </tr>`;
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
  setBreadcrumb("User Directory", "user-list");
  const me = activeUser();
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
      <div class="module-header"><div class="module-header-copy"><span class="eyebrow">USER MANAGEMENT</span><h1>Users</h1><p>Manage accounts, roles, and access.</p></div><div class="module-actions">${me.role === "Admin" ? `<button id="add-user-button" class="stock-button primary">+ Add User</button>` : ""}</div></div>
      <div class="stats-grid">
        <div class="metric-card"><div class="metric-copy"><div class="metric-label">Total Users</div><div class="metric-value">${total}</div></div><span class="metric-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg></span></div>
        <div class="metric-card"><div class="metric-copy"><div class="metric-label">Active Users</div><div class="metric-value">${active}</div></div><span class="metric-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg></span></div>
        <div class="metric-card"><div class="metric-copy"><div class="metric-label">Admins</div><div class="metric-value">${admins}</div></div><span class="metric-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3 19 6v5c0 5-3.5 8-7 10-3.5-2-7-5-7-10V6l7-3Z"/><path d="m9 12 2 2 4-4"/></svg></span></div>
        <div class="metric-card"><div class="metric-copy"><div class="metric-label">Inactive Users</div><div class="metric-value">${inactive}</div></div><span class="metric-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></svg></span></div>
      </div>
      <div class="search-panel">
        <div class="search-control"><input id="user-search" placeholder="Search by User ID, username, or role" /></div>
        <select id="user-role-filter"><option value="">All Roles</option><option>Admin</option><option>Manager</option><option>Staff</option></select>
        <select id="user-status-filter"><option value="">All Statuses</option><option>Active</option><option>Inactive</option></select>
      </div>
      <div class="table-card"><table class="data-table"><thead><tr><th>UserID</th><th>Username</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody id="user-table-body">${users.map(userRow).join("")}</tbody></table></div>
    </div>`;
    bindUserList(container, users);
  } catch (error) {
    renderError(container, error.message || "Could not load users.");
  }
}

function renderAddUser(container) {
  setBreadcrumb("Add User", "add-user");
  container.innerHTML = `<div class="module-page">
    <div class="module-header"><div class="module-header-copy"><span class="eyebrow">USER MANAGEMENT</span><h1>Add User</h1><p>Create an account and assign its workspace access.</p></div><div class="module-actions"><button class="stock-button secondary" id="back-users">Back to users</button></div></div>
    <form class="form-card" id="add-user-form">
      <h3>Account credentials</h3><p class="form-intro">Create a new operator or administrator account.</p>
      <div class="form-grid">
        <div><label class="form-label">Username <em>*</em></label><input class="stock-input" name="username" maxlength="50" required /></div>
        <div><label class="form-label">Role <em>*</em></label><select class="stock-select" name="role" required><option value="Staff">Staff</option><option value="Manager">Manager</option></select></div>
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
    const passwordMessage = passwordError(String(data.get("password") || ""));
    if (passwordMessage) {
      setInlineError(errorBox, passwordMessage);
      showToast(passwordMessage, "error");
      return;
    }
    try {
      await api.post("/api/users", {
        username: String(data.get("username")).trim(),
        password: data.get("password"),
        role: data.get("role"),
        status: data.get("status")
      });
      showToast("User added.");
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
    showToast("Staff can only update their own profile.", "error");
    return;
  }
  const canManageAccess = me.role === "Admin" && me.id !== id;
  setBreadcrumb(canManageAccess ? "Edit User" : "Edit Profile", canManageAccess ? "user-list" : "my-profile");

  container.innerHTML = `<div class="module-page"><p class="helper">Loading profile…</p></div>`;
  try {
    const response = await api.get(`/api/users/${encodeURIComponent(id)}`);
    const user = response.data;
    const isAdmin = me.role === "Admin";
    const pageTitle = canManageAccess ? "Edit User" : "Edit Profile";
    const accessFields = canManageAccess
      ? `<div><label class="form-label">Role <em>*</em></label><select class="stock-select" name="role" required><option ${user.role === "Staff" ? "selected" : ""}>Staff</option><option ${user.role === "Manager" ? "selected" : ""}>Manager</option>${user.role === "Admin" ? "<option selected>Admin</option>" : ""}</select></div><div><label class="form-label">Status <em>*</em></label><select class="stock-select" name="status" required><option ${user.status === "Active" ? "selected" : ""}>Active</option><option ${user.status === "Inactive" ? "selected" : ""}>Inactive</option></select></div>`
      : `<div><label class="form-label">Role</label><input class="stock-input" value="${escapeHtml(user.role)}" readonly />${isAdmin ? `<div class="helper">You cannot change your own Admin role.</div>` : ""}</div><div><label class="form-label">Account status</label><input class="stock-input" value="${escapeHtml(user.status)}" readonly />${isAdmin ? `<div class="helper">You cannot change your own account status.</div>` : ""}</div>`;
    setBreadcrumb(pageTitle, canManageAccess ? "user-list" : "my-profile");
    container.innerHTML = `<div class="module-page">
      <div class="module-header"><div class="module-header-copy"><span class="eyebrow">USER MANAGEMENT</span><h1>${pageTitle}</h1><p>${canManageAccess ? "Update account details and access." : isAdmin ? "Update your own account details." : "Role and status are managed by an administrator."}</p></div><div class="module-actions"><button class="stock-button secondary" id="back-users">Back</button></div></div>
      <form class="form-card" id="edit-user-form">
        <div class="form-grid">
          <div><label class="form-label">User ID</label><input class="stock-input" value="${escapeHtml(user.id)}" readonly /></div>
          <div><label class="form-label">Username <em>*</em></label><input class="stock-input" name="username" value="${escapeHtml(user.username)}" maxlength="50" required /></div>
          ${accessFields}
          <div class="full"><label class="form-label">New password</label><input class="stock-input" name="password" type="password" minlength="8" placeholder="Leave blank to keep the current password" /></div>
        </div>
        <div class="error-text" id="user-form-error" role="alert" aria-live="assertive" hidden></div>
        <div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-edit-user">Cancel</button><button class="stock-button primary" type="submit">Save changes</button></div>
      </form>
    </div>`;
    document.getElementById("back-users").addEventListener("click", () => canManageAccess ? renderUsers(container) : renderUserProfile(container));
    document.getElementById("cancel-edit-user").addEventListener("click", () => canManageAccess ? renderUsers(container) : renderUserProfile(container));
    container.querySelector("#edit-user-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const errorBox = form.querySelector("#user-form-error");
      setInlineError(errorBox, "");
      if (!form.reportValidity()) return;
      const data = new FormData(form);
      const payload = { username: String(data.get("username")).trim() };
      if (data.get("password")) {
        const message = passwordError(String(data.get("password")));
        if (message) {
          setInlineError(errorBox, message);
          showToast(message, "error");
          return;
        }
        payload.password = data.get("password");
      }
      if (canManageAccess) {
        payload.role = data.get("role");
        payload.status = data.get("status");
      }
      try {
        const updated = await api.put(`/api/users/${encodeURIComponent(id)}`, payload);
        if (id === me.id) {
          setSessionUser({ ...me, ...updated.data });
          const name = document.getElementById("current-user-info");
          const avatar = document.getElementById("profile-avatar");
          if (name) name.textContent = updated.data.username;
          if (avatar) avatar.textContent = updated.data.username.trim().slice(0, 1).toUpperCase();
        }
        showToast("Profile updated.");
        return canManageAccess ? renderUsers(container) : renderUserProfile(container);
      } catch (error) {
        setInlineError(errorBox, error.message);
        showToast(error.message, "error");
      }
    });
  } catch (error) {
    renderError(container, error.message || "Could not load this profile.");
  }
}

function confirmDeactivateUser(container, user) {
  const hasTransactions = Number(user.transactionCount || 0) > 0;
  const blocked = user.id === activeUser().id || hasTransactions;
  const reasons = [
    user.id === activeUser().id ? "Cannot deactivate your own account." : "",
    hasTransactions ? "User has existing stock transactions." : ""
  ].filter(Boolean);
  const modalMessage = blocked
    ? "This account cannot be deactivated."
    : `This will set <strong>${escapeHtml(user.username)}</strong>'s status to <strong>Inactive</strong>.`;
  openModal("Deactivate user?", `<div class="confirm-icon" aria-hidden="true"></div><p class="modal-copy">${modalMessage}</p>${reasons.map((reason) => `<div class="modal-alert" role="alert">${escapeHtml(reason)}</div>`).join("")}<div class="modal-actions"><button id="cancel-deactivate-user" class="stock-button secondary">Cancel</button><button id="confirm-deactivate-user" class="stock-button danger" ${blocked ? "disabled" : ""}>Confirm deactivation</button></div>`);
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
  setBreadcrumb("My Profile", "my-profile");
  const me = activeUser();
  if (!me.id) return renderError(container, "No active session was found.");
  container.innerHTML = `<div class="module-page"><p class="helper">Loading profile…</p></div>`;
  try {
    const response = await api.get(`/api/users/${encodeURIComponent(me.id)}`);
    const user = response.data;
    setSessionUser({ ...me, ...user });
    const scopeCopy = user.role !== "Admin"
      ? "You can view and update your own profile details. Directory and system settings are managed by an administrator."
      : "You can manage directory accounts, role assignments, and inventory workspace settings.";
    container.innerHTML = `<div class="profile-page module-page"><div class="module-header"><div class="module-header-copy"><span class="eyebrow">USER MANAGEMENT</span><h1>My Profile</h1><p>Review your identity, role, and access scope.</p></div></div><div class="profile-layout"><section class="profile-panel profile-main-panel"><div class="profile-identity"><div class="profile-avatar-large">${getUserInitials(user.username)}</div><div class="profile-identity-copy"><h3>${escapeHtml(user.username)}</h3><p>${escapeHtml(user.role)} · User ID ${escapeHtml(user.id)}</p></div><span class="status">${escapeHtml(user.status)}</span></div><div class="profile-section-heading"><div><span>Account details</span><small>Directory information</small></div></div><dl class="profile-field-grid"><div><dt>User ID</dt><dd>${escapeHtml(user.id)}</dd></div><div><dt>Username</dt><dd>${escapeHtml(user.username)}</dd></div><div><dt>Role</dt><dd>${escapeHtml(user.role)}</dd></div><div><dt>Account status</dt><dd><span class="status">${escapeHtml(user.status)}</span></dd></div></dl><div class="profile-actions"><button class="stock-button danger" id="profile-signout">Sign out</button><button class="stock-button primary" id="profile-edit">Edit profile</button></div></section><aside class="profile-panel profile-side-panel"><div class="profile-side-head"><span class="profile-section-kicker">ACCESS SCOPE</span><span class="status">${escapeHtml(user.status)}</span></div><h3>${escapeHtml(user.role)} access</h3><p>${scopeCopy}</p><dl class="profile-summary-list"><div><dt>Role</dt><dd>${escapeHtml(user.role)}</dd></div><div><dt>Directory access</dt><dd>${user.role === "Admin" ? "Full access" : "Restricted"}</dd></div><div><dt>Workspace</dt><dd>stockroom.</dd></div></dl><div class="profile-note">Permissions are checked by the server before restricted operations.</div></aside></div></div>`;
    document.getElementById("profile-edit").addEventListener("click", () => renderEditUser(container, user.id));
    document.getElementById("profile-signout").addEventListener("click", () => document.getElementById("logout-btn").click());
  } catch (error) {
    renderError(container, error.message || "Could not load your profile.");
  }
}

export function renderUserSubView(container, subview) {
  if (subview === "add-user") {
    if (activeUser().role !== "Admin") return renderUserProfile(container);
    return renderAddUser(container);
  }
  if (subview === "my-profile") return renderUserProfile(container);
  return renderUsers(container);
}
