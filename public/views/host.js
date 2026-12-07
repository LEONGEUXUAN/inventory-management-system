import { getSessionUser } from "/js/utils.js";

const MODULES = {
  goods: { currentPage: "inventory", scripts: ["goods", "warehouse"] },
  warehouse: { currentPage: "planning", scripts: ["goods", "warehouse"] },
  transactions: { currentPage: "transactions", scripts: ["goods", "warehouse", "transactions"] },
  feedback: { currentPage: "feedback", scripts: ["feedback"] }
};

function getOrPlaceholder(id) {
  const existing = document.getElementById(id);
  if (existing) return existing;
  const placeholder = document.createElement("div");
  placeholder.id = id;
  placeholder.hidden = true;
  document.getElementById("module-placeholders").appendChild(placeholder);
  return placeholder;
}

window.get = getOrPlaceholder;
window.currentPage = "";
window.currentUser = null;
window.isAdmin = () => window.currentUser?.role === "Admin";
window.getCachedUser = () => window.currentUser;
window.setSessionUser = (user) => { window.currentUser = user; };
// The teammate helper updates a sidebar inside its original shell; this module
// host delegates navigation state and titles to the parent MVC shell instead.
window.highlightNavigation = () => {};
window.requireAdmin = () => {
  if (window.isAdmin()) return true;
  window.showToast("Administrator access is required.");
  return false;
};
window.showToast = (message) => {
  const toast = getOrPlaceholder("toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(window.__teamToastTimer);
  window.__teamToastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
};
window.navigate = (route) => {
  const routeMap = {
    inventory: "goods",
    add: "goods",
    planning: "warehouse",
    transactions: "transactions",
    reports: "transactions",
    feedback: "feedback"
  };
  const mapped = routeMap[route];
  if (mapped) window.parent.postMessage({ type: "ims-module-navigation", route: mapped }, window.location.origin);
};

function loadClassicScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Could not load module script: ${src}`));
    document.body.appendChild(script);
  });
}

async function start() {
  const moduleName = new URLSearchParams(window.location.search).get("module");
  const config = MODULES[moduleName];
  if (!config) throw new Error("Unknown module.");

  const user = await getSessionUser();
  if (!user) throw new Error("Your session has expired. Sign in again to continue.");
  window.currentUser = user;
  window.currentPage = config.currentPage;

  const fragmentResponse = await fetch(`/views/${moduleName}.html`, { credentials: "same-origin", cache: "no-store" });
  if (!fragmentResponse.ok) throw new Error(`Could not load ${moduleName} screen (${fragmentResponse.status}).`);
  document.getElementById("workspace").innerHTML = await fragmentResponse.text();
  const activePage = document.getElementById(config.currentPage);
  if (!activePage) throw new Error(`The ${moduleName} screen is missing its root section.`);
  activePage.hidden = false;
  const moduleHeading = activePage.querySelector(".heading");
  if (moduleHeading) moduleHeading.appendChild(document.getElementById("topTheme"));
  const hasRefreshButton = Boolean(document.getElementById("refreshDatabase"));

  await loadClassicScript("/views/shared-db.js");
  for (const scriptName of config.scripts) {
    await loadClassicScript(`/views/${scriptName}.js`);
  }

  if (moduleName !== "feedback") {
    await window.loadDatabase();
    window.initDatabaseSync();
    if (!hasRefreshButton) {
      document.getElementById("databaseStatus").hidden = true;
      document.getElementById("refreshDatabase").hidden = true;
    }
  }
  const initializers = {
    goods: window.initGoods,
    warehouse: window.initWarehouse,
    transactions: window.initTransactions,
    feedback: window.initFeedback
  };
  initializers[moduleName]();
  if (moduleName === "transactions") void window.loadTransactions();
  if (moduleName === "feedback") window.applyFeedbackRole();
  document.title = `${moduleName[0].toUpperCase()}${moduleName.slice(1)} · stockroom.`;
}

start().catch((error) => {
  const workspace = document.getElementById("workspace");
  workspace.innerHTML = `<div class="module-load-error" role="alert">${String(error.message || "Module failed to load.").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char])}</div>`;
  window.showToast(error.message || "Module failed to load.");
});
