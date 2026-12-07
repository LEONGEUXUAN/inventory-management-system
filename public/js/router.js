import { closeModal, getSessionUser, logout, renderTeammateModule, showToast } from "./utils.js";
import { renderOverview } from "./modules/overview.js";
import { renderUserSubView } from "./modules/users.js";
import { renderSupplierSubView } from "./modules/suppliers.js";

const ROUTES = {
  overview: { render: renderOverview },
  users: { render: renderUserSubView },
  suppliers: { render: renderSupplierSubView },
  goods: { render: (container) => renderTeammateModule(container, "goods", "Goods checking and management") },
  warehouse: { render: (container) => renderTeammateModule(container, "warehouse", "Warehouse location management", "warehouse-module-frame") },
  transactions: { render: (container) => renderTeammateModule(container, "transactions", "Stock transactions and analytic reports") },
  feedback: { render: (container) => renderTeammateModule(container, "feedback", "Operational feedback") }
};

const SUBVIEWS = {
  overview: { route: "overview", title: "Overview" },
  "view-goods": { route: "goods", title: "View Goods" },
  "add-goods": { route: "goods", title: "Add Goods", action: "add-goods", adminOnly: true },
  "edit-goods": { route: "goods", title: "Edit / Check Stock via View Goods" },
  "warehouse-layout": { route: "warehouse", title: "Warehouse Layout" },
  "user-list": { route: "users", title: "User Directory", view: "user-list", adminOnly: true },
  "add-user": { route: "users", title: "Add User", view: "add-user", adminOnly: true },
  "my-profile": { route: "users", title: "My Profile", view: "my-profile" },
  "supplier-list": { route: "suppliers", title: "Supplier Directory", view: "supplier-list" },
  "add-supplier": { route: "suppliers", title: "Add Supplier", view: "add-supplier", adminOnly: true },
  "supplier-rating": { route: "suppliers", title: "Supplier Performance", view: "supplier-rating", adminOnly: true },
  "stock-transactions": { route: "transactions", title: "Stock Transactions" },
  "analytic-reports": { route: "transactions", title: "Analytic Reports", action: "analytic-reports" },
  "feedback-list": { route: "feedback", title: "Feedback" }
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
let activeSubKey = "";
let activeSupplierContext = null;

function applyNavPermissions(user) {
  document.querySelectorAll("[data-admin-only]").forEach((item) => {
    item.hidden = user.role !== "Admin";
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
  if (routeKey === "users" && sessionUser?.role !== "Admin") return "my-profile";
  return DEFAULT_SUBVIEWS[routeKey] || DEFAULT_SUBVIEWS.goods;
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
  if (view.adminOnly && sessionUser?.role !== "Admin") {
    const fallback = defaultSubview(view.route);
    navigate(view.route, fallback);
    return;
  }

  if (SUBVIEWS[activeSubKey]?.route === view.route) setActiveSubView(subKey);
  activeSupplierContext = view.route === "suppliers" && supplierContext?.supplierId
    ? { supplierId: supplierContext.supplierId, mode: supplierContext.mode === "edit" ? "edit" : "detail" }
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

async function navigate(routeKey, subKey, supplierContext = null) {
  const resolvedRoute = ROUTES[routeKey] ? routeKey : routeKey === "profile" ? "users" : "goods";
  const key = SUBVIEWS[subKey]?.route === resolvedRoute ? subKey : defaultSubview(resolvedRoute);
  let view = SUBVIEWS[key];
  if (view.adminOnly && sessionUser?.role !== "Admin") {
    view = SUBVIEWS[defaultSubview(view.route)];
    subKey = defaultSubview(view.route);
  } else {
    subKey = key;
  }

  if (resolvedRoute === "suppliers" && supplierContext?.supplierId) {
    activeSupplierContext = {
      supplierId: supplierContext.supplierId,
      mode: supplierContext.mode === "edit" && sessionUser?.role === "Admin" ? "edit" : "detail"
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
      await route.render(container);
      if (view.action) runTeammateAction(view.action);
      if (view.route === "transactions") watchTransactionSubviewHooks(container.querySelector(".teammate-module-frame"));
    }
  } catch (error) {
    container.innerHTML = `<div class="module-page"><div class="error-text" role="alert">${error.message || "Unable to load this view."}</div></div>`;
    showToast(error.message || "Unable to load this view.", "error");
  }
}

function openModule(routeKey) {
  const group = document.querySelector(`.nav-group[data-route="${routeKey}"]`);
  if (!group) return;
  const firstVisible = [...group.querySelectorAll(".nav-subitem")].find((item) => !item.hidden);
  if (group.dataset.route === SUBVIEWS[activeSubKey]?.route) {
    const open = group.classList.toggle("is-open");
    group.querySelector(".nav-parent").setAttribute("aria-expanded", String(open));
    return;
  }
  if (firstVisible) navigate(routeKey, firstVisible.dataset.sub);
}

window.appNavigate = (routeKey, subKey) => navigate(routeKey, subKey);

window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin || event.data?.type !== "ims-module-navigation") return;
  const allowedRoutes = new Set(["goods", "warehouse", "transactions", "feedback"]);
  if (allowedRoutes.has(event.data.route)) navigate(event.data.route);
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

window.addEventListener("hashchange", () => {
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
  applyNavPermissions(user);
  document.getElementById("current-user-info").textContent = user.username;
  document.getElementById("current-user-role").textContent = user.role;
  document.getElementById("profile-avatar").textContent = String(user.username || "").trim().slice(0, 1).toUpperCase() || "--";
  const target = routeFromHash();
  if (target) navigate(target.routeKey, target.subKey, target.supplierContext);
  else navigate("overview", "overview");
});
