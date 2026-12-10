import { api, escapeHtml, getCachedUser } from "../utils.js";

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function number(value) {
  return new Intl.NumberFormat().format(value);
}

function metric(label, value, icon) {
  return `<article class="metric-card"><div class="metric-copy"><div class="metric-label">${label}</div><div class="metric-value">${value}</div></div><span class="metric-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${icon}</svg></span></article>`;
}

function lowStockItems(goods) {
  return goods.filter((item) => item.qty === 0 || (Number.isSafeInteger(item.lowStockThreshold) && item.qty <= item.lowStockThreshold));
}

function transactionRows(transactions) {
  if (!transactions.length) return `<div class="overview-empty">No stock transactions have been recorded yet.</div>`;
  return `<div class="overview-activity-list">${transactions.slice(0, 5).map((item) => {
    const date = new Date(item.createdAt);
    const dateLabel = Number.isNaN(date.getTime()) ? "" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    return `<div class="overview-activity-row"><div class="overview-activity-main"><strong>${escapeHtml(item.goodsName || item.goodsId)}</strong><span>${escapeHtml(item.id)} · ${escapeHtml(item.type)}</span></div><div class="overview-activity-side"><strong>${number(item.qty)} ${escapeHtml(item.goodsUnit || "units")}</strong><span>${escapeHtml(dateLabel)}</span></div></div>`;
  }).join("")}</div>`;
}

function quickLink(route, subview, label, description) {
  return `<button type="button" class="overview-shortcut" data-dashboard-route="${route}" data-dashboard-subview="${subview}"><span>${label}<small class="inline-note">${description}</small></span><span aria-hidden="true">›</span></button>`;
}

export async function renderOverview(container) {
  const user = getCachedUser() || { username: "there" };
  const routeAllowed = (route, subview) => window.isWorkspaceRouteAllowed?.(route, subview) === true;
  const canViewTransactions = routeAllowed("transactions", "stock-transactions");
  window.setWorkspaceBreadcrumb?.("Overview", "overview");
  container.innerHTML = `<div class="module-page"><p class="helper">Loading your workspace overview…</p></div>`;

  const [inventoryResult, supplierResult, transactionResult] = await Promise.allSettled([
    api.get("/api/snapshot"),
    api.get("/api/suppliers"),
    canViewTransactions ? api.get("/api/transactions") : Promise.resolve([])
  ]);
  const inventory = inventoryResult.status === "fulfilled" ? inventoryResult.value : null;
  const goods = Array.isArray(inventory?.goods) ? inventory.goods : [];
  const suppliers = supplierResult.status === "fulfilled" && Array.isArray(supplierResult.value?.data)
    ? supplierResult.value.data
    : [];
  const transactions = transactionResult.status === "fulfilled" && Array.isArray(transactionResult.value)
    ? transactionResult.value
    : [];
  const alerts = lowStockItems(goods);
  const activeSuppliers = suppliers.filter((supplier) => supplier.status === "Active").length;
  const totalUnits = goods.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  const alertRows = alerts.length
    ? alerts.slice(0, 6).map((item) => `<tr><td><span class="strong">${escapeHtml(item.name)}</span><span class="inline-note">${escapeHtml(item.id)}</span></td><td>${number(item.qty)} ${escapeHtml(item.unit)}</td><td><span class="status low">${item.qty === 0 ? "Out of stock" : "Low stock"}</span></td></tr>`).join("")
    : `<tr><td colspan="3" class="empty-state">No items need stock attention.</td></tr>`;
  const quickLinks = canViewTransactions
    ? quickLink("goods", "add-goods", "Add goods", "Register an inventory item") +
      quickLink("warehouse", "warehouse-layout", "Goods Location", "Browse warehouse zones and racks") +
      quickLink("suppliers", "add-supplier", "Add supplier", "Add a procurement partner") +
      quickLink("transactions", "stock-transactions", "Stock transactions", "Record and review stock movement") +
      quickLink("users", "user-list", "User management", "Manage workspace accounts")
    : quickLink("goods", "add-goods", "Add goods", "Register an inventory item") +
      quickLink("goods", "view-goods", "View goods", "Check quantities and locations") +
      quickLink("warehouse", "warehouse-layout", "Goods Location", "Browse warehouse zones and racks") +
      quickLink("feedback", "feedback-list", "Send feedback", "Share an operational issue") +
      quickLink("users", "my-profile", "My profile", "Review your account details");
  const rightPanel = canViewTransactions
    ? `<section class="detail-card overview-panel"><div class="overview-panel-heading"><div><h2>Recent transactions</h2><p>Latest stock movements</p></div><button class="stock-button secondary" type="button" data-dashboard-route="transactions" data-dashboard-subview="stock-transactions">View all</button></div>${transactionResult.status === "fulfilled" ? transactionRows(transactions) : `<div class="overview-empty">Could not load recent transactions.</div>`}</section>`
    : `<section class="detail-card overview-panel"><div class="overview-panel-heading"><div><h2>Quick access</h2><p>Common workspace tasks</p></div></div><div class="overview-shortcuts">${quickLinks}</div></section>`;
  const dataNote = !inventory
    ? `<div class="overview-note" role="status">Could not load inventory summary. You can still open modules from the sidebar.</div>`
    : supplierResult.status !== "fulfilled"
      ? `<div class="overview-note" role="status">Could not load supplier totals.</div>`
      : "";

  container.innerHTML = `<div class="module-page overview-page"><div class="module-header"><div class="module-header-copy"><span class="eyebrow">STOCKROOM WORKSPACE</span><h1>${greeting()}, ${escapeHtml(user.username || "there")}</h1><p>Your inventory at a glance. Choose a workspace task or review items that need attention.</p></div></div>${dataNote}<div class="stats-grid">${metric("Product types", inventory ? number(goods.length) : "—", "<path d=\"M4 7 12 3l8 4-8 4-8-4Zm0 0v10l8 4 8-4V7m-8 4v10\"/>")}${metric("Units in stock", inventory ? number(totalUnits) : "—", "<path d=\"M4 6h16v14H4zM8 6V4h8v2m-8 5h8m-8 4h5\"/>")}${metric("Stock alerts", inventory ? number(alerts.length) : "—", "<path d=\"M12 3 2.8 20h18.4L12 3Zm0 6v5m0 3h.01\"/>")}${metric("Active suppliers", supplierResult.status === "fulfilled" ? number(activeSuppliers) : "—", "<path d=\"M3 20v-1.5A3.5 3.5 0 0 1 6.5 15h5a3.5 3.5 0 0 1 3.5 3.5V20m-6-7a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-7a3.5 3.5 0 0 1 0 6.8M17 15h.5a3.5 3.5 0 0 1 3.5 3.5V20\"/>")}</div><div class="overview-layout"><section class="detail-card overview-panel"><div class="overview-panel-heading"><div><h2>Stock needing attention</h2><p>${alerts.length ? `${number(alerts.length)} item${alerts.length === 1 ? "" : "s"} at or below the reorder level` : "Inventory levels are in range"}</p></div><button class="stock-button secondary" type="button" data-dashboard-route="goods" data-dashboard-subview="view-goods">View goods</button></div><div class="table-card overview-stock-table"><table class="data-table"><thead><tr><th>Item</th><th>On hand</th><th>Status</th></tr></thead><tbody>${alertRows}</tbody></table></div></section>${rightPanel}</div>${canViewTransactions ? `<section class="detail-card overview-panel overview-quick-panel"><div class="overview-panel-heading"><div><h2>Quick access</h2><p>Common workspace tasks</p></div></div><div class="overview-shortcuts">${quickLinks}</div></section>` : ""}</div>`;

  container.querySelectorAll("[data-dashboard-route]").forEach((button) => {
    button.hidden = !routeAllowed(button.dataset.dashboardRoute, button.dataset.dashboardSubview);
    button.addEventListener("click", () => window.appNavigate?.(button.dataset.dashboardRoute, button.dataset.dashboardSubview));
  });
}
