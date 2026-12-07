import { closeModal, escapeHtml, openModal, showToast } from "../core/ui.js";
import { getCachedUser } from "../core/auth.js";

const goods = [
  { id: "G001", name: "Ball bearings", category: "Mechanical", location: "Rack A-01", quantity: 420, unit: "pcs", minimum: 80, allocated: 320, updated: "2h ago", status: "Active" },
  { id: "G002", name: "Glass panels", category: "Materials", location: "Rack A-04", quantity: 145, unit: "sheets", minimum: 60, allocated: 145, updated: "1d ago", status: "Active" },
  { id: "G003", name: "Machine gears", category: "Mechanical", location: "Rack B-07", quantity: 12, unit: "pcs", minimum: 20, allocated: 12, updated: "4h ago", status: "Active" },
  { id: "G004", name: "Cleaning supplies", category: "Maintenance", location: "Rack C-03", quantity: 18, unit: "units", minimum: 25, allocated: 14, updated: "3h ago", status: "Active" },
  { id: "G005", name: "Electrical cables", category: "Electrical", location: "Rack B-02", quantity: 310, unit: "rolls", minimum: 90, allocated: 210, updated: "5h ago", status: "Active" },
  { id: "G006", name: "Steel bolts", category: "Fasteners", location: "Rack C-05", quantity: 935, unit: "boxes", minimum: 100, allocated: 0, updated: "30m ago", status: "Active" }
];

function admin() { return (getCachedUser() || {}).role === "Admin"; }
function lowStock(item) { return item.quantity <= item.minimum; }
function unassigned(item) { return Math.max(0, item.quantity - item.allocated); }

function goodsCard(item) {
  const low = lowStock(item);
  return `<article class="goods-card" data-goods-id="${item.id}">
    <div class="goods-card-head"><div><span class="goods-code">${item.id}</span><h3>${escapeHtml(item.name)}</h3><span class="goods-category">${escapeHtml(item.category)}</span></div><span class="pill ${low ? "warning" : ""}">${low ? "Low stock" : "In stock"}</span></div>
    <div class="goods-card-meta"><div><span>Location</span><strong>${escapeHtml(item.location)}</strong></div><div><span>Quantity</span><strong>${item.quantity} ${item.unit}</strong></div><div><span>Unassigned</span><strong>${unassigned(item)} ${item.unit}</strong></div></div>
    <div class="goods-card-foot"><span>Updated ${item.updated}</span><button data-goods-action="inspect" data-goods-id="${item.id}">Inspect</button></div>
  </article>`;
}

function goodsRow(item) {
  const low = lowStock(item);
  return `<tr><td><button class="link" data-goods-action="inspect" data-goods-id="${item.id}">${item.id}</button></td><td class="strong">${escapeHtml(item.name)}</td><td>${escapeHtml(item.category)}</td><td>${escapeHtml(item.location)}</td><td>${item.quantity} ${item.unit}</td><td><span class="pill ${low ? "warning" : ""}">${low ? "Low stock" : "In stock"}</span></td><td><button class="action-link" data-goods-action="inspect" data-goods-id="${item.id}">View</button></td></tr>`;
}

function formMarkup(item = {}) {
  return `<form id="goods-form" class="drawer-form"><div class="form-grid">
    <div><label class="form-label">Goods ID</label><input class="stock-input" value="${item.id || "Auto-generated"}" readonly /></div>
    <div><label class="form-label">Quantity <em>*</em></label><input class="stock-input" name="quantity" type="number" min="0" value="${item.quantity ?? 0}" required /></div>
    <div class="full"><label class="form-label">Goods name <em>*</em></label><input class="stock-input" name="name" value="${escapeHtml(item.name || "")}" placeholder="e.g. Industrial servo motor" required /></div>
    <div><label class="form-label">Category <em>*</em></label><select class="stock-select" name="category" required><option value="">Select category</option>${["Mechanical", "Materials", "Electrical", "Maintenance", "Fasteners"].map((v) => `<option ${item.category === v ? "selected" : ""}>${v}</option>`).join("")}</select></div>
    <div><label class="form-label">Storage unit <em>*</em></label><select class="stock-select" name="unit" required><option value="">Select unit</option>${["pcs", "units", "boxes", "rolls", "sheets"].map((v) => `<option ${item.unit === v ? "selected" : ""}>${v}</option>`).join("")}</select></div>
    <div><label class="form-label">Location</label><input class="stock-input" name="location" value="${escapeHtml(item.location || "Unassigned")}" placeholder="e.g. Rack A-01" /></div>
    <div><label class="form-label">Low-stock threshold <em>*</em></label><input class="stock-input" name="minimum" type="number" min="0" value="${item.minimum ?? 20}" required /></div>
  </div><p class="helper">Required fields are checked before the record is saved. Quantity and threshold must be zero or greater.</p><div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-goods-form">Cancel</button><button class="stock-button primary" type="submit">${item.id ? "Save changes" : "Add goods"}</button></div></form>`;
}

function openGoodsForm(item) {
  openModal(item ? `Update ${item.id}` : "Add goods", formMarkup(item));
  document.getElementById("cancel-goods-form").addEventListener("click", closeModal);
  document.getElementById("goods-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const quantity = Number(data.get("quantity"));
    const minimum = Number(data.get("minimum"));
    if (!data.get("name") || !data.get("category") || !data.get("unit") || quantity < 0 || minimum < 0) return showToast("Complete the required fields with valid values.");
    const payload = { name: data.get("name").trim(), category: data.get("category"), unit: data.get("unit"), location: data.get("location").trim() || "Unassigned", quantity, minimum };
    if (item) Object.assign(item, payload, { updated: "just now" });
    else goods.push({ id: `G${String(goods.length + 1).padStart(3, "0")}`, ...payload, allocated: 0, updated: "just now", status: "Active" });
    closeModal();
    renderGoods(document.getElementById("view-container"));
    showToast(item ? "Goods record updated." : "Goods record added.");
  });
}

function openGoodsDetails(item) {
  const low = lowStock(item);
  openModal(`${item.id} · ${item.name}`, `<div class="feedback-detail"><div class="subtle-card"><span class="pill ${low ? "warning" : ""}">${low ? "Low stock" : "In stock"}</span><p class="helper">Last updated ${item.updated}</p></div><div class="detail-stat-grid"><div class="detail-stat"><span>Goods ID</span><strong>${item.id}</strong></div><div class="detail-stat"><span>Category</span><strong>${escapeHtml(item.category)}</strong></div><div class="detail-stat"><span>Total quantity</span><strong>${item.quantity} ${item.unit}</strong></div><div class="detail-stat"><span>Allocated</span><strong>${item.allocated} ${item.unit}</strong></div><div class="detail-stat"><span>Unassigned</span><strong>${unassigned(item)} ${item.unit}</strong></div><div class="detail-stat"><span>Storage location</span><strong>${escapeHtml(item.location)}</strong></div></div><div class="form-actions"><button class="stock-button secondary" id="close-goods-detail">Close</button>${admin() ? `<button class="stock-button primary" id="edit-goods-detail">Edit goods</button><button class="stock-button danger" id="deactivate-goods-detail">Deactivate</button>` : ""}</div></div>`);
  document.getElementById("close-goods-detail").addEventListener("click", closeModal);
  document.getElementById("edit-goods-detail")?.addEventListener("click", () => openGoodsForm(item));
  document.getElementById("deactivate-goods-detail")?.addEventListener("click", () => {
    if (item.allocated > 0) return showToast("This goods record still has allocated stock.");
    item.status = "Inactive";
    closeModal();
    renderGoods(document.getElementById("view-container"));
    showToast(`${item.id} deactivated.`);
  });
}

export function renderGoods(container) {
  const lowCount = goods.filter(lowStock).length;
  const totalUnits = goods.reduce((sum, item) => sum + item.quantity, 0);
  const unassignedUnits = goods.reduce((sum, item) => sum + unassigned(item), 0);
  document.getElementById("topbar-actions").innerHTML = `${admin() ? `<button id="add-goods-button" class="stock-button primary">+ Add goods</button>` : ""}`;
  container.innerHTML = `<div class="module-page"><div class="module-heading"><div><span class="eyebrow">01 / STOCKROOM CATALOG</span><h2>Goods checking &amp; management</h2><p>Keep the catalog, stock status, and storage allocation in one place.</p></div></div>
    <div class="kpi-grid"><div class="kpi-card"><span class="kpi-label">Goods types</span><div class="kpi-value">${goods.length}</div><span class="kpi-note">Active catalog</span></div><div class="kpi-card"><span class="kpi-label">Total storage units</span><div class="kpi-value">${totalUnits.toLocaleString()}</div><span class="kpi-note">Across all locations</span></div><div class="kpi-card warning"><span class="kpi-label">Needs attention</span><div class="kpi-value">${lowCount}</div><span class="kpi-note">Low-stock alerts</span></div><div class="kpi-card"><span class="kpi-label">Unassigned goods</span><div class="kpi-value">${unassignedUnits.toLocaleString()}</div><span class="kpi-note">Ready for allocation</span></div></div>
    <div class="operations-toolbar"><span class="toolbar-copy">Search goods by name, ID, category, or rack.</span><div class="toolbar-actions"><div class="view-toggle"><button data-goods-view="cards">Cards</button><button class="active" data-goods-view="table">Rows</button></div><button class="stock-button secondary" id="export-goods-button">Export</button></div></div>
    <div class="filter-bar"><div class="search-control"><input id="goods-search" placeholder="Search goods, ID, or rack..." /></div><select id="goods-status-filter"><option value="">All statuses</option><option value="in">In stock</option><option value="low">Low stock</option></select><select id="goods-location-filter"><option value="">All locations</option>${[...new Set(goods.map((item) => item.location))].map((location) => `<option>${escapeHtml(location)}</option>`).join("")}</select></div>
    <div id="goods-results" class="goods-grid"></div></div>`;
  const search = document.getElementById("goods-search");
  const status = document.getElementById("goods-status-filter");
  const location = document.getElementById("goods-location-filter");
  const results = document.getElementById("goods-results");
  let view = "table";
  function refresh() {
    const term = search.value.toLowerCase().trim();
    const filtered = goods.filter((item) => {
      const textMatch = !term || `${item.id} ${item.name} ${item.category} ${item.location}`.toLowerCase().includes(term);
      const statusMatch = !status.value || (status.value === "low" ? lowStock(item) : !lowStock(item));
      return textMatch && statusMatch && (!location.value || item.location === location.value) && item.status === "Active";
    });
    results.className = view === "cards" ? "goods-grid is-visible" : "table-card";
    results.innerHTML = filtered.length ? view === "cards" ? filtered.map(goodsCard).join("") : `<table class="data-table"><thead><tr><th>Goods ID</th><th>Item</th><th>Category</th><th>Location</th><th>Quantity</th><th>Status</th><th></th></tr></thead><tbody>${filtered.map(goodsRow).join("")}</tbody></table>` : `<div class="empty-panel">No goods match the selected filters.</div>`;
    results.querySelectorAll("[data-goods-action=inspect]").forEach((button) => button.addEventListener("click", (event) => { event.stopPropagation(); const item = goods.find((entry) => entry.id === button.dataset.goodsId); if (item) openGoodsDetails(item); }));
    results.querySelectorAll(".goods-card").forEach((card) => card.addEventListener("click", () => { const item = goods.find((entry) => entry.id === card.dataset.goodsId); if (item) openGoodsDetails(item); }));
  }
  [search, status, location].forEach((field) => field.addEventListener("input", refresh));
  document.querySelectorAll("[data-goods-view]").forEach((button) => button.addEventListener("click", () => { view = button.dataset.goodsView; document.querySelectorAll("[data-goods-view]").forEach((item) => item.classList.toggle("active", item === button)); refresh(); }));
  document.getElementById("add-goods-button")?.addEventListener("click", () => openGoodsForm());
  document.getElementById("export-goods-button").addEventListener("click", () => showToast("Goods export is ready for the database-connected version."));
  refresh();
}
