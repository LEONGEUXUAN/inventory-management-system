import { closeModal, getSessionUser, logout, renderTeammateModule, showToast } from "./utils.js";
import { renderOverview } from "./modules/overview.js";
import { renderUserSubView } from "./modules/users.js";
import { renderSupplierSubView } from "./modules/suppliers.js";

const ROUTES = {
  overview: { render: renderOverview },
  users: { render: renderUserSubView },
  suppliers: { render: renderSupplierSubView },
  goods: { render: (container) => renderTeammateModule(container, "goods", "Goods checking and management") },
  warehouse: { render: (container, locateGoodsId) => renderTeammateModule(container, "warehouse", "Warehouse location management", "warehouse-module-frame", locateGoodsId) },
  transactions: { render: (container) => renderTeammateModule(container, "transactions", "Stock transactions and analytic reports") },
  feedback: { render: (container) => renderTeammateModule(container, "feedback", "Operational feedback") }
};

const ROUTE_ROLES = {
  all: Object.freeze(["Admin", "Manager", "Staff"]),
  admin: Object.freeze(["Admin"]),
  manager: Object.freeze(["Admin", "Manager"])
};

const SUBVIEWS = {
  overview: { route: "overview", title: "Overview", allowedRoles: ROUTE_ROLES.all },
  "view-goods": { route: "goods", title: "View Goods", allowedRoles: ROUTE_ROLES.all },
  "add-goods": { route: "goods", title: "Add Goods", action: "add-goods", allowedRoles: ROUTE_ROLES.manager },
  "edit-goods": { route: "goods", title: "Edit / Check Stock via View Goods", allowedRoles: ROUTE_ROLES.all },
  "warehouse-layout": { route: "warehouse", title: "Warehouse Layout", allowedRoles: ROUTE_ROLES.all },
  "user-list": { route: "users", title: "User Directory", view: "user-list", allowedRoles: ROUTE_ROLES.admin },
  "add-user": { route: "users", title: "Add User", view: "add-user", allowedRoles: ROUTE_ROLES.admin },
  "my-profile": { route: "users", title: "My Profile", view: "my-profile", allowedRoles: ROUTE_ROLES.all },
  "supplier-list": { route: "suppliers", title: "Supplier Directory", view: "supplier-list", allowedRoles: ROUTE_ROLES.all },
  "add-supplier": { route: "suppliers", title: "Add Supplier", view: "add-supplier", allowedRoles: ROUTE_ROLES.admin },
  "supplier-rating": { route: "suppliers", title: "Supplier Performance", view: "supplier-rating", allowedRoles: ROUTE_ROLES.admin },
  "supplier-edit": { route: "suppliers", title: "Edit Supplier", allowedRoles: ROUTE_ROLES.admin },
  "stock-transactions": { route: "transactions", title: "Stock Transactions", allowedRoles: ROUTE_ROLES.admin },
  "analytic-reports": { route: "transactions", title: "Analytic Reports", action: "analytic-reports", allowedRoles: ROUTE_ROLES.admin },
  "feedback-list": { route: "feedback", title: "Feedback", allowedRoles: ROUTE_ROLES.all }
};

const DEFAULT_SUBVIEWS = {
  overview: "overview",
  goods: "view-goods",
  warehouse: "warehouse-layout",
  users: "user-list",
  suppliers: "supplier-list",
  transactions: "stock-transactions",
  feedback: "feedback-list"
};

let sessionUser = null;
let sessionReady = false;
let activeSubKey = "";
let activeSupplierContext = null;

function canAccessSubView(subKey, user = sessionUser) {
  return Boolean(user && SUBVIEWS[subKey]?.allowedRoles.includes(user.role));
}

window.isWorkspaceRouteAllowed = (routeKey, subKey) =>
  SUBVIEWS[subKey]?.route === routeKey && canAccessSubView(subKey);

function applyNavPermissions(user) {
  document.querySelectorAll("#sidebar-nav .nav-subitem[data-sub]").forEach((item) => {
    item.hidden = !canAccessSubView(item.dataset.sub, user);
  });
  document.querySelectorAll("#sidebar-nav .nav-group").forEach((group) => {
    const items = [...group.querySelectorAll(".nav-subitem[data-sub]")];
    group.hidden = items.length === 0 || items.every((item) => item.hidden);
  });
}

function setActiveSubView(subKey) {
  const view = SUBVIEWS[subKey];
  if (!view) return;
  activeSubKey = subKey;
  document.querySelector(".main").dataset.activeRoute = view.route;

  document.querySelectorAll(".nav-group").forEach((group) => {
    const current = group.dataset.route === view.route;
    group.classList.toggle("is-current", current);
    group.classList.toggle("is-open", current);
    group.querySelector(".nav-parent").setAttribute("aria-expanded", String(current));
  });
  document.querySelectorAll(".nav-subitem").forEach((item) => {
    item.classList.toggle("is-active", item.dataset.sub === subKey);
  });
  document.getElementById("current-module-title").textContent = view.title;
}

function defaultSubview(routeKey) {
  if (routeKey === "profile") return "my-profile";
  const candidate = DEFAULT_SUBVIEWS[routeKey] || DEFAULT_SUBVIEWS.goods;
  if (canAccessSubView(candidate)) return candidate;
  if (routeKey === "users" && canAccessSubView("my-profile")) return "my-profile";
  return "overview";
}

function writeRouteHash(routeKey, subKey) {
  const supplier = routeKey === "suppliers" ? activeSupplierContext : null;
  const recordPath = supplier
    ? `/${encodeURIComponent(supplier.supplierId)}${supplier.mode === "edit" ? "/edit" : ""}`
    : "";
  const nextHash = `#${routeKey}${recordPath || `/${subKey}`}`;
  if (window.location.hash !== nextHash) window.history.replaceState(null, "", nextHash);
}

function routeFromHash() {
  const parts = window.location.hash.slice(1).split("/").filter(Boolean);
  if (!parts.length) return null;
  if (parts[0] === "profile") return { routeKey: "users", subKey: "my-profile" };
  if (parts[0] === "suppliers" && /^S[A-Za-z0-9_-]+$/.test(parts[1] || "")) {
    let supplierId = parts[1];
    try {
      supplierId = decodeURIComponent(supplierId);
    } catch {
      return { routeKey: "suppliers", subKey: "supplier-list" };
    }
    return {
      routeKey: "suppliers",
      subKey: "supplier-list",
      supplierContext: { supplierId, mode: parts[2] === "edit" ? "edit" : "detail" }
    };
  }
  return { routeKey: parts[0], subKey: parts[1] || "" };
}

function setWorkspaceBreadcrumb(subTitle, subKey = activeSubKey, supplierContext = null) {
  let view = SUBVIEWS[subKey];
  if (!view) return;
  if (!canAccessSubView(subKey) || (supplierContext?.mode === "edit" && !canAccessSubView("supplier-edit"))) {
    const fallback = defaultSubview(view.route);
    navigate(view.route, fallback);
    return;
  }

  if (SUBVIEWS[activeSubKey]?.route === view.route) setActiveSubView(subKey);
  activeSupplierContext = view.route === "suppliers" && supplierContext?.supplierId
    ? { supplierId: supplierContext.supplierId, mode: supplierContext.mode === "edit" && canAccessSubView("supplier-edit") ? "edit" : "detail" }
    : null;
  const title = document.getElementById("current-module-title");
  if (title && subTitle) title.textContent = subTitle;
  writeRouteHash(view.route, subKey);
}

window.setWorkspaceBreadcrumb = setWorkspaceBreadcrumb;

function syncTransactionSubview(frame, subKey) {
  if (!frame?.isConnected || activeSubKey === subKey) return;
  const view = SUBVIEWS[subKey];
  if (view) setWorkspaceBreadcrumb(view.title, subKey);
}

function bindTransactionSubviewHooks(frame) {
  const doc = frame?.contentDocument;
  if (!doc || frame.dataset.transactionNavBound === "true") return;
  const transactionTab = doc.getElementById("txTabTransactions");
  const reportsTab = doc.getElementById("txTabReports");
  if (!transactionTab || !reportsTab || !transactionTab.onclick || !reportsTab.onclick) return;

  transactionTab.addEventListener("click", () => syncTransactionSubview(frame, "stock-transactions"));
  reportsTab.addEventListener("click", () => syncTransactionSubview(frame, "analytic-reports"));
  frame.dataset.transactionNavBound = "true";
}

function watchTransactionSubviewHooks(frame) {
  let attempts = 0;
  function attach() {
    if (!frame?.isConnected) return;
    bindTransactionSubviewHooks(frame);
    if (frame.dataset.transactionNavBound !== "true" && attempts++ < 100) window.setTimeout(attach, 100);
  }
  attach();
}

function runTeammateAction(action) {
  const frame = document.querySelector("#view-container .teammate-module-frame");
  if (!frame) return;
  let attempts = 0;

  function attempt() {
    if (!frame.isConnected) return;
    try {
      const doc = frame.contentDocument;
      if (!doc) return;
      bindTransactionSubviewHooks(frame);

      const id = action === "add-goods" ? "addButton" : "txTabReports";
      const button = doc.getElementById(id);
      if (button?.onclick) {
        button.click();
        return;
      }
    } catch {
      return;
    }

    if (attempts++ < 100) window.setTimeout(attempt, 100);
  }

  attempt();
}

async function navigate(routeKey, subKey, supplierContext = null, locateGoodsId = null) {
  const resolvedRoute = ROUTES[routeKey] ? routeKey : routeKey === "profile" ? "users" : "goods";
  const key = SUBVIEWS[subKey]?.route === resolvedRoute ? subKey : defaultSubview(resolvedRoute);
  let view = SUBVIEWS[key];
  const supplierEditDenied = supplierContext?.mode === "edit" && !canAccessSubView("supplier-edit");
  if (!canAccessSubView(key) || supplierEditDenied) {
    view = SUBVIEWS[defaultSubview(view.route)];
    subKey = defaultSubview(view.route);
  } else {
    subKey = key;
  }

  if (resolvedRoute === "suppliers" && supplierContext?.supplierId) {
    activeSupplierContext = {
      supplierId: supplierContext.supplierId,
      mode: supplierContext.mode === "edit" && canAccessSubView("supplier-edit") ? "edit" : "detail"
    };
  } else {
    activeSupplierContext = null;
  }

  const route = ROUTES[view.route] || ROUTES.goods;
  setActiveSubView(subKey);
  writeRouteHash(view.route, subKey);
  const container = document.getElementById("view-container");

  try {
    if (view.route === "users" || view.route === "suppliers") {
      await route.render(container, view.view, activeSupplierContext);
    } else {
      await route.render(container, view.route === "warehouse" ? locateGoodsId : null);
      if (view.action) runTeammateAction(view.action);
      if (view.route === "transactions") watchTransactionSubviewHooks(container.querySelector(".teammate-module-frame"));
    }
  } catch (error) {
    container.innerHTML = `<div class="module-page"><div class="error-text" role="alert">${error.message || "Could not load this view."}</div></div>`;
    showToast(error.message || "Could not load this view.", "error");
  }
}

function openModule(routeKey) {
  const group = document.querySelector(`.nav-group[data-route="${routeKey}"]`);
  if (!group || group.hidden) return;
  const firstVisible = [...group.querySelectorAll(".nav-subitem")].find((item) => !item.hidden);
  if (group.dataset.route === SUBVIEWS[activeSubKey]?.route) {
    const open = group.classList.toggle("is-open");
    group.querySelector(".nav-parent").setAttribute("aria-expanded", String(open));
    return;
  }
  if (firstVisible) navigate(routeKey, firstVisible.dataset.sub);
}

window.appNavigate = (routeKey, subKey) => navigate(routeKey, subKey);
window.appLocateGoods = (id) => {
  if (!sessionUser || activeSubKey !== "overview" || typeof id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(id)) return;
  return navigate("warehouse", "warehouse-layout", null, id);
};

window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin || event.data?.type !== "ims-module-navigation") return;
  const frame = document.querySelector("#view-container .teammate-module-frame");
  if (!frame || event.source !== frame.contentWindow) return;
  const allowedRoutes = new Set(["goods", "warehouse", "transactions", "feedback"]);
  if (!allowedRoutes.has(event.data.route)) return;
  const locateGoodsId = event.data.locateGoodsId;
  if (locateGoodsId !== undefined && (typeof locateGoodsId !== "string" || !/^G\d{3,9}$/.test(locateGoodsId))) return;
  navigate(event.data.route, undefined, null, event.data.route === "warehouse" ? locateGoodsId : null);
});

document.getElementById("sidebar-nav").addEventListener("click", (event) => {
  const subItem = event.target.closest(".nav-subitem");
  if (subItem) {
    const view = SUBVIEWS[subItem.dataset.sub];
    if (view) navigate(view.route, subItem.dataset.sub);
    return;
  }

  const parent = event.target.closest(".nav-parent");
  if (parent) openModule(parent.dataset.route);
});

document.getElementById("modal-close").addEventListener("click", closeModal);
document.getElementById("logout-btn").addEventListener("click", logout);

function updateSessionUser(user) {
  sessionUser = user || null;
  sessionReady = Boolean(sessionUser);
  applyNavPermissions(sessionUser);
  if (!sessionUser) {
    window.location.replace("/login.html");
    return;
  }

  document.getElementById("current-user-info").textContent = sessionUser.username;
  document.getElementById("current-user-role").textContent = sessionUser.role;
  document.getElementById("profile-avatar").textContent = String(sessionUser.username || "").trim().slice(0, 1).toUpperCase() || "--";

  const activeView = SUBVIEWS[activeSubKey];
  if (activeView && (!canAccessSubView(activeSubKey) || (activeSupplierContext?.mode === "edit" && !canAccessSubView("supplier-edit")))) {
    const context = activeSupplierContext?.supplierId ? { supplierId: activeSupplierContext.supplierId, mode: "detail" } : null;
    navigate(activeView.route, defaultSubview(activeView.route), context);
  } else if (activeSubKey === "overview") {
    navigate("overview", "overview");
  }
}

window.addEventListener("ims-session-user-change", (event) => updateSessionUser(event.detail?.user));

window.addEventListener("hashchange", () => {
  if (!sessionReady) return;
  const target = routeFromHash();
  if (target) navigate(target.routeKey, target.subKey, target.supplierContext);
  else navigate("overview", "overview");
});

getSessionUser().then((user) => {
  if (!user) {
    window.location.replace("/login.html");
    return;
  }

  sessionUser = user;
  sessionReady = true;
  applyNavPermissions(user);
  document.getElementById("current-user-info").textContent = user.username;
  document.getElementById("current-user-role").textContent = user.role;
  document.getElementById("profile-avatar").textContent = String(user.username || "").trim().slice(0, 1).toUpperCase() || "--";
  const target = routeFromHash();
  if (target) navigate(target.routeKey, target.subKey, target.supplierContext);
  else navigate("overview", "overview");
});
