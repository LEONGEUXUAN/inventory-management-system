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
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    window.dispatchEvent(new CustomEvent("ims-session-user-change", { detail: { user } }));
  }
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

export function renderTeammateModule(container, moduleName, title, extraClass = "", locateGoodsId = null) {
  const stockroom = ["goods", "warehouse"].includes(moduleName);
  const params = new URLSearchParams(stockroom ? { embed: moduleName } : { module: moduleName });
  if (moduleName === "warehouse" && typeof locateGoodsId === "string") {
    params.set("locate", locateGoodsId);
  }
  const frameUrl = (stockroom ? "/stockroom/?" : "/views/host.html?") + params.toString();
  container.innerHTML = `<iframe class="teammate-module-frame ${extraClass}" src="${frameUrl.replace(/&/g, "&amp;")}" title="${title}" loading="eager"></iframe>`;
  if (["goods", "warehouse"].includes(moduleName)) {
    const frame = container.querySelector("iframe");
    frame.addEventListener("load", () => {
      const doc = frame.contentDocument;
      if (!doc?.body) return;
      const resize = () => { if(frame.isConnected) frame.style.height = Math.max(740, Math.min(30000, doc.body.scrollHeight)) + "px"; };
      resize();
      const observer = new ResizeObserver(resize);
      observer.observe(doc.body);
      const cleanup = new MutationObserver(() => { if(!frame.isConnected) {observer.disconnect();cleanup.disconnect();} });
      cleanup.observe(container,{childList:true});
    });
  }
}
