async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    credentials: "same-origin",
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || data.message || `Request failed (${res.status})`);
    error.status = res.status;
    throw error;
  }
  return data;
}

export const api = {
  get: (url) => request(url),
  post: (url, body) => request(url, { method: "POST", body: JSON.stringify(body) }),
  put: (url, body) => request(url, { method: "PUT", body: JSON.stringify(body) }),
  del: (url) => request(url, { method: "DELETE" })
};

let currentUser = null;

export function setSessionUser(user) {
  currentUser = user;
}

export function getUserInitials(username = "") {
  const parts = String(username).trim().split(/[\s_-]+/).filter(Boolean);
  if (parts.length > 1) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return String(username).trim().slice(0, 2).toUpperCase() || "--";
}

export async function getSessionUser() {
  try {
    const response = await api.get("/api/auth/me");
    currentUser = response.user || null;
    return currentUser;
  } catch {
    currentUser = null;
    return null;
  }
}

export function getCachedUser() {
  return currentUser;
}

export async function logout() {
  try {
    await api.post("/api/auth/logout", {});
  } finally {
    currentUser = null;
    window.location.replace("/logout.html");
  }
}

let toastTimer = null;

export function showToast(message, type = "info") {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.dataset.type = type;
  el.setAttribute("role", "alert");
  el.setAttribute("aria-live", type === "error" ? "assertive" : "polite");
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 4000);
}

export function renderError(container, message) {
  container.innerHTML = `<div class="module-page"><div class="error-text" role="alert">${escapeHtml(message)}</div></div>`;
  showToast(message, "error");
}

export function setInlineError(element, message) {
  if (!element) return;
  element.textContent = message || "";
  element.hidden = !message;
}

export function openModal(title, html) {
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-body").innerHTML = html;
  document.getElementById("modal-backdrop").classList.remove("hidden");
}

export function closeModal() {
  document.getElementById("modal-backdrop").classList.add("hidden");
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderTeammateModule(container, moduleName, title, extraClass = "") {
  container.innerHTML = `<iframe class="teammate-module-frame ${extraClass}" src="/views/host.html?module=${encodeURIComponent(moduleName)}" title="${title}" loading="eager"></iframe>`;
}
