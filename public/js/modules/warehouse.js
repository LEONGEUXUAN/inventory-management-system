import { closeModal, escapeHtml, openModal, showToast } from "../core/ui.js";
import { getCachedUser } from "../core/auth.js";

const racks = [
  { id: "R01", zone: "Zone A", level: "Ambient", occupancy: 92, units: 184, skus: 4, capacity: 4500, goods: [{ name: "Ball bearings", code: "G001", qty: 480, slot: "Bin A-04" }] },
  { id: "R02", zone: "Zone A", level: "Ambient", occupancy: 78, units: 142, skus: 3, capacity: 4500, goods: [{ name: "Glass panels", code: "G002", qty: 145, slot: "Bin A-05" }] },
  { id: "R03", zone: "Zone A", level: "Ambient", occupancy: 65, units: 96, skus: 2, capacity: 4500, goods: [] },
  { id: "R04", zone: "Zone A", level: "Ambient", occupancy: 88, units: 210, skus: 5, capacity: 4500, goods: [{ name: "Cleaning supplies", code: "G004", qty: 14, slot: "Bin C-03" }] },
  { id: "R05", zone: "Zone A", level: "Ambient", occupancy: 95, units: 240, skus: 6, capacity: 4500, goods: [{ name: "Electrical cables", code: "G005", qty: 310, slot: "Bin B-02" }] },
  { id: "R06", zone: "Zone A", level: "Ambient", occupancy: 86, units: 168, skus: 4, capacity: 4500, goods: [] },
  { id: "R07", zone: "Zone B", level: "Cold / secure", occupancy: 74, units: 130, skus: 3, capacity: 3600, goods: [{ name: "Optical sensor", code: "G007", qty: 45, slot: "Bin B-07" }] },
  { id: "R08", zone: "Zone B", level: "Cold / secure", occupancy: 60, units: 88, skus: 2, capacity: 3600, goods: [] },
  { id: "R09", zone: "Zone B", level: "Cold / secure", occupancy: 81, units: 156, skus: 4, capacity: 3600, goods: [] },
  { id: "R10", zone: "Zone B", level: "Cold / secure", occupancy: 90, units: 195, skus: 5, capacity: 3600, goods: [] },
  { id: "R11", zone: "Zone B", level: "Cold / secure", occupancy: 54, units: 72, skus: 2, capacity: 3600, goods: [] },
  { id: "R12", zone: "Zone B", level: "Cold / secure", occupancy: 73, units: 118, skus: 3, capacity: 3600, goods: [] }
];

let selectedRack = "R01";
let planningMode = false;
function admin() { return (getCachedUser() || {}).role === "Admin"; }
function selected() { return racks.find((rack) => rack.id === selectedRack) || racks[0]; }
function rackClass(rack) { return rack.id === selectedRack ? "selected" : rack.occupancy >= 90 ? "warning" : rack.occupancy === 0 ? "empty" : ""; }

function inspectorMarkup(rack) {
  return `<aside class="inspector"><div class="inspector-head"><div><span class="eyebrow">Selected rack inspector</span><h3>Rack ${rack.id}</h3><p class="inspector-subtitle">${rack.level} storage · ${rack.zone}</p></div><span class="pill ${rack.occupancy >= 90 ? "warning" : ""}">${rack.occupancy}% occupied</span></div>
    <div class="inspector-grid"><div class="detail-stat"><span>Dimensions</span><strong>2.7 × 1.1 × 4.5m</strong></div><div class="detail-stat"><span>Max capacity</span><strong>${rack.capacity.toLocaleString()} kg</strong></div><div class="detail-stat"><span>Stored units</span><strong>${rack.units}</strong></div></div>
    <div class="section-head"><h4>Rack levels</h4><span class="helper">${Math.max(1, Math.ceil(rack.occupancy / 45))} active levels</span></div><div class="subtle-card" style="margin-top:10px;"><div class="progress-label"><span>Capacity used</span><b>${rack.occupancy}%</b></div><div class="progress"><i style="width:${rack.occupancy}%;"></i></div><p class="helper">${rack.units} units · ${rack.skus} SKUs assigned</p></div>
    <div class="section-head" style="margin-top:18px;"><h4>Stored goods</h4><span class="helper">${rack.goods.length} SKU assigned</span></div><div class="stored-list">${rack.goods.length ? rack.goods.map((item) => `<div class="stored-item"><div><strong>${escapeHtml(item.name)}</strong><small>${item.code} · ${item.slot}</small></div><b>${item.qty} pcs</b></div>`).join("") : `<div class="empty-panel">No goods are assigned to this rack.</div>`}</div>
    <div class="form-actions"><button class="stock-button secondary" id="store-goods-button">Store / move goods</button>${admin() && planningMode ? `<button class="stock-button primary" id="edit-rack-button">Edit properties</button>` : ""}</div></aside>`;
}

function openStoreModal(rack) {
  openModal(`Store goods in ${rack.id}`, `<form id="store-goods-form" class="drawer-form"><div class="subtle-card">Selected location <strong>${rack.id} · ${rack.zone}</strong><p class="helper">The database version will check capacity and goods classification before saving.</p></div><div><label class="form-label">Goods item <em>*</em></label><select class="stock-select" name="goods" required><option value="">Select goods</option><option>G001 · Ball bearings</option><option>G002 · Glass panels</option><option>G005 · Electrical cables</option></select></div><div><label class="form-label">Quantity <em>*</em></label><input class="stock-input" name="quantity" type="number" min="1" value="10" required /></div><div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-store">Cancel</button><button class="stock-button primary">Confirm allocation</button></div></form>`);
  document.getElementById("cancel-store").addEventListener("click", closeModal);
  document.getElementById("store-goods-form").addEventListener("submit", (event) => { event.preventDefault(); closeModal(); showToast(`Goods allocation queued for ${rack.id}.`); });
}

function openRackEditor(rack, container) {
  openModal(`Edit ${rack.id} properties`, `<form id="rack-form" class="drawer-form"><div><label class="form-label">Rack label <em>*</em></label><input class="stock-input" name="id" value="${rack.id}" required /></div><div><label class="form-label">Capacity (kg) <em>*</em></label><input class="stock-input" name="capacity" type="number" min="1" value="${rack.capacity}" required /></div><div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-rack">Cancel</button><button class="stock-button primary">Apply properties</button></div></form>`);
  document.getElementById("cancel-rack").addEventListener("click", closeModal);
  document.getElementById("rack-form").addEventListener("submit", (event) => { event.preventDefault(); const data = new FormData(event.currentTarget); rack.id = data.get("id").trim().toUpperCase(); rack.capacity = Number(data.get("capacity")); selectedRack = rack.id; closeModal(); renderWarehouse(container); showToast("Rack properties updated."); });
}

export function renderWarehouse(container) {
  const rack = selected();
  document.getElementById("topbar-actions").innerHTML = `${admin() ? `<button id="planning-mode-button" class="stock-button ${planningMode ? "primary" : "secondary"}">${planningMode ? "Done editing" : "Edit layout"}</button>` : ""}`;
  container.innerHTML = `<div class="module-page"><div class="module-heading"><div><span class="eyebrow">02 / WAREHOUSE FLOORPLAN</span><h2>Warehouse location map</h2><p>Find a rack, inspect capacity, and understand where inventory is stored.</p></div><span class="access-badge">${planningMode ? "Planning mode" : "Storage mode"}</span></div>
    <div class="warehouse-toolbar"><input id="warehouse-search" placeholder="Search goods or rack..." /><select id="warehouse-location"><option>SKU-1042 · Servo Motor X4</option><option>G001 · Ball bearings</option><option>G005 · Electrical cables</option></select><button id="locate-rack" class="stock-button primary">Locate</button><button id="clear-rack" class="stock-button secondary">Clear selection</button></div>
    <div class="operations-layout two-column" style="margin-top:14px;"><section class="floor-plan"><div class="floor-plan-head"><div><h3>Floor plan · Main depot</h3><p class="helper">Click a rack to inspect its stored goods and capacity.</p></div><div class="legend"><span class="selected">Selected</span><span>Standard</span><span class="warning">Near capacity</span></div></div>${["Zone A", "Zone B"].map((zone) => `<div class="zone-block"><div class="zone-title"><span>${zone} · ${zone === "Zone A" ? "R01–R06" : "R07–R12"}</span><span>${Math.round(racks.filter((item) => item.zone === zone).reduce((sum, item) => sum + item.occupancy, 0) / 6)}% utilization</span></div><div class="rack-grid">${racks.filter((item) => item.zone === zone).map((item) => `<button class="rack-card ${rackClass(item)}" data-rack-id="${item.id}"><span class="rack-row"><strong>${item.id}</strong><b>${item.occupancy}%</b></span><div class="rack-progress"><i style="width:${item.occupancy}%;"></i></div><small>${item.units} units · ${item.skus} SKUs</small></button>`).join("")}</div></div>`).join("")}</section>${inspectorMarkup(rack)}</div></div>`;
  container.querySelectorAll("[data-rack-id]").forEach((button) => button.addEventListener("click", () => { selectedRack = button.dataset.rackId; renderWarehouse(container); }));
  document.getElementById("planning-mode-button")?.addEventListener("click", () => { planningMode = !planningMode; renderWarehouse(container); });
  document.getElementById("clear-rack").addEventListener("click", () => { selectedRack = "R01"; renderWarehouse(container); });
  document.getElementById("locate-rack").addEventListener("click", () => { const selectedOption = document.getElementById("warehouse-location").value; selectedRack = selectedOption.startsWith("G001") ? "R01" : selectedOption.startsWith("G005") ? "R05" : "R02"; renderWarehouse(container); showToast(`Located inventory in ${selectedRack}.`); });
  document.getElementById("warehouse-search").addEventListener("keydown", (event) => { if (event.key !== "Enter") return; const term = event.currentTarget.value.toLowerCase().trim(); const match = racks.find((item) => `${item.id} ${item.goods.map((good) => good.name).join(" ")}`.toLowerCase().includes(term)); if (match) { selectedRack = match.id; renderWarehouse(container); showToast(`Located inventory in ${selectedRack}.`); } else if (term) showToast("No rack or stored goods matched that search."); });
  document.getElementById("store-goods-button").addEventListener("click", () => openStoreModal(selected()));
  document.getElementById("edit-rack-button")?.addEventListener("click", () => openRackEditor(selected(), container));
}
