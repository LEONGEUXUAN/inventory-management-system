import { closeModal, escapeHtml, openModal, showToast } from "../core/ui.js";
import { getCachedUser } from "../core/auth.js";

const suppliers = [
  {
    id: "S001", name: "Apex Logistics Sdn Bhd", contact: "Ahmad Razak", phone: "+603-88214590", email: "sales@apexlogistics.com.my", address: "No. 12, Jalan Industri 3, 47100 Puchong, Selangor", rating: 4.5, status: "Active", linkedGoods: true,
    orders: [{ id: "T001", goods: "Industrial Pallet Wrap (500mm)", quantity: "240 Rolls", date: "2025-02-14", rating: "Evaluated (4.8 / 5)" }, { id: "T002", goods: "Heavy-Duty Corrugated Cartons (L)", quantity: "1,500 Units", date: "2025-02-28", rating: "Evaluated (4.2 / 5)" }, { id: "T005", goods: "Barcode Thermal Labels (100×150mm)", quantity: "80 Boxes", date: "2025-03-10", rating: "Pending Evaluation" }]
  },
  { id: "S002", name: "Klang Valley Packaging Sdn Bhd", contact: "Tan Wei Ming", phone: "+603-55102344", email: "orders@kvpackaging.com.my", address: "Lot 8, Kawasan Perindustrian Klang, Selangor", rating: 1.8, status: "Active", linkedGoods: true, orders: [{ id: "T004", goods: "Packaging Cartons", quantity: "400 Units", date: "2025-02-04", rating: "Evaluated (1.8 / 5)" }] },
  { id: "S003", name: "Metro Tech Supply Sdn Bhd", contact: "Nurul Aina", phone: "+603-77289100", email: "contact@metrotech.com.my", address: "21, Jalan Teknologi, 47810 Petaling Jaya, Selangor", rating: 4.0, status: "Inactive", linkedGoods: false, orders: [] }
];

function currentUser() {
  return getCachedUser() || { id: "U001", username: "admin_leong", role: "Admin" };
}

function admin() {
  return currentUser().role === "Admin";
}

function stars(value) { return `<span class="rating-value">${Number(value).toFixed(1)} / 5</span>`; }

function supplierRow(supplier) {
  const low = supplier.rating < 2;
  const action = admin()
    ? `<button class="action-link ${supplier.status === "Active" ? "danger" : ""}" data-supplier-action="${supplier.status === "Active" ? "deactivate" : "activate"}" data-supplier-id="${supplier.id}">${supplier.status === "Active" ? "Deactivate" : "Activate"}</button>`
    : `<span class="permission-note">View only</span>`;
  return `<tr>
    <td><button class="link" data-supplier-action="detail" data-supplier-id="${supplier.id}">${supplier.id}</button></td>
    <td class="strong">${escapeHtml(supplier.name)}</td>
    <td>${escapeHtml(supplier.contact)}</td>
    <td>${escapeHtml(supplier.phone)}</td>
    <td>${escapeHtml(supplier.email)}</td>
    <td>${supplier.rating.toFixed(1)} ${stars(supplier.rating)} ${low ? `<span class="status low">Low</span>` : ""}</td>
    <td><span class="status ${supplier.status === "Inactive" ? "inactive" : ""}">${supplier.status}</span></td>
    <td>${action}</td>
  </tr>`;
}

function bindSupplierList(container) {
  const body = container.querySelector("#supplier-table-body");
  const search = container.querySelector("#supplier-search");
  const status = container.querySelector("#supplier-status");

  function bindRows() {
    body.querySelectorAll("[data-supplier-action=detail]").forEach((button) => {
      button.addEventListener("click", () => renderSupplierDetails(container, button.dataset.supplierId));
    });
    body.querySelectorAll("[data-supplier-action=deactivate]").forEach((button) => {
      button.addEventListener("click", () => {
        const supplier = suppliers.find((item) => item.id === button.dataset.supplierId);
        if (supplier) confirmDeactivateSupplier(container, supplier);
      });
    });
    body.querySelectorAll("[data-supplier-action=activate]").forEach((button) => {
      button.addEventListener("click", () => {
        const supplier = suppliers.find((item) => item.id === button.dataset.supplierId);
        if (supplier) { supplier.status = "Active"; refresh(); showToast(`${supplier.name} is active again.`); }
      });
    });
  }

  function refresh() {
    const term = search.value.toLowerCase().trim();
    const filtered = suppliers.filter((supplier) => {
      const textMatch = !term || `${supplier.id} ${supplier.name} ${supplier.contact}`.toLowerCase().includes(term);
      return textMatch && (!status.value || supplier.status === status.value);
    });
    body.innerHTML = filtered.length ? filtered.map(supplierRow).join("") : `<tr><td class="empty-state" colspan="8">No suppliers match the selected filters.</td></tr>`;
    bindRows();
  }

  search.addEventListener("input", refresh);
  status.addEventListener("change", refresh);
  document.getElementById("add-supplier-button")?.addEventListener("click", () => renderAddSupplier(container));
  bindRows();
}

export function renderSuppliers(container) {
  const active = suppliers.filter((supplier) => supplier.status === "Active").length;
  const low = suppliers.filter((supplier) => supplier.rating < 2).length;
  document.getElementById("topbar-actions").innerHTML = admin() ? `<button id="add-supplier-button" class="stock-button primary">Add supplier</button>` : "";
  container.innerHTML = `<div class="module-page">
    <div class="module-heading"><div><span class="access-badge">PROCUREMENT DIRECTORY</span><span class="eyebrow" style="margin-left:10px;color:#687188;">Updated just now</span><h2>Suppliers</h2></div></div>
    <div class="stats-grid three">
      <div class="metric-card"><div class="metric-label">Total Suppliers</div><div class="metric-value">${suppliers.length}</div><div class="metric-note">100% Verified</div><div style="color:#596477;font-size:12px;">Registered vendor accounts</div></div>
      <div class="metric-card"><div class="metric-label">Active Suppliers</div><div class="metric-value">${active}</div><div class="metric-note">${((active / suppliers.length) * 100).toFixed(1)}% Active</div><div style="color:#596477;font-size:12px;">Approved for purchase orders</div></div>
      <div class="metric-card warning"><div class="metric-label">Low Rating Alerts</div><div class="metric-value">${low}</div><div class="metric-note" style="color:#b42318;">Below 2.5 / 5</div><div style="color:#596477;font-size:12px;">Requires quality review</div></div>
    </div>
    <div class="search-panel"><div class="search-control"><input id="supplier-search" placeholder="Search by SupplierID, supplier name, or contact person..." /></div><span style="font-size:12px;color:#596477;">Status:</span><select id="supplier-status"><option value="">All</option><option>Active</option><option>Inactive</option></select></div>
    <div class="table-card"><table class="data-table"><thead><tr><th>SupplierID</th><th>SupplierName</th><th>Contact Person</th><th>Phone</th><th>Email</th><th>Average Rating</th><th>Status</th><th>Actions</th></tr></thead><tbody id="supplier-table-body">${suppliers.map(supplierRow).join("")}</tbody></table></div>
  </div>`;
  bindSupplierList(container);
}

function renderAddSupplier(container) {
  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-suppliers">Back to suppliers</button>`;
  container.innerHTML = `<div class="module-page"><div class="module-heading"><div><span class="eyebrow">Supplier Module /</span><strong style="margin-left:6px;">Add Supplier</strong><h2>Add New Supplier</h2></div><span class="access-badge"># Next Auto-ID: S004</span></div>
    <div class="form-shell"><form class="form-card" id="add-supplier-form"><h4>Vendor Registration</h4><h3>Supplier Profile Details</h3><p class="form-intro">Fields marked with <b style="color:#d13b3b;">*</b> are required.</p><div class="form-grid">
      <div><label class="form-label">Supplier ID</label><input class="stock-input" value="S004" readonly /><div class="helper">Auto-generated sequential identifier</div></div>
      <div><label class="form-label">Status</label><select class="stock-select" name="status"><option>Active</option><option>Inactive</option></select><div class="helper">Active suppliers can receive purchase orders.</div></div>
      <div><label class="form-label">Supplier Name <em>*</em></label><input class="stock-input" name="name" placeholder="e.g. Apex Logistics Sdn Bhd" required /><div class="helper">Checked against existing active and inactive suppliers.</div></div>
      <div><label class="form-label">Contact Person <em>*</em></label><input class="stock-input" name="contact" placeholder="e.g. Faridah Rahman" required /></div>
      <div><label class="form-label">Phone <em>*</em></label><input class="stock-input" name="phone" placeholder="+603-88924510" pattern="\\+60[0-9- ]{8,}" required /><div class="helper">Format: +60X-XXXXXXX</div></div>
      <div><label class="form-label">Email <em>*</em></label><input class="stock-input" name="email" type="email" placeholder="procurement@supplier.com" required /></div>
      <div class="full"><label class="form-label">Address <em>*</em></label><textarea class="stock-textarea" name="address" placeholder="Registered warehouse or billing address" required></textarea></div>
    </div><div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-add-supplier">Cancel</button><button class="stock-button primary" type="submit">Add supplier</button></div></form>
    <aside class="side-card"><h3>Validation Checklist</h3><p class="helper">Real-time onboarding checks</p><div class="checklist"><div>All required fields completed</div><div>No duplicate supplier name</div><div>Valid +60X-XXXXXXX phone</div><div>Valid email address format</div></div><div class="subtle-card" style="margin-top:22px;"><strong>Recent Registry</strong><div class="summary-row"><span>Global Packaging Co.</span><b>S001</b></div><div class="summary-row"><span>Metro Hardware Supply</span><b>S002</b></div><div class="summary-row"><span>Klang Valley Freight</span><b>S003</b></div></div></aside></div></div>`;
  document.getElementById("back-suppliers").addEventListener("click", () => renderSuppliers(container));
  document.getElementById("cancel-add-supplier").addEventListener("click", () => renderSuppliers(container));
  container.querySelector("#add-supplier-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name")).trim();
    if (suppliers.some((supplier) => supplier.name.toLowerCase() === name.toLowerCase())) return showToast("Supplier name already exists.");
    suppliers.push({ id: `S${String(suppliers.length + 1).padStart(3, "0")}`, name, contact: data.get("contact"), phone: data.get("phone"), email: data.get("email"), address: data.get("address"), rating: 0, status: data.get("status"), linkedGoods: false, orders: [] });
    renderSuppliers(container);
    showToast("Supplier successfully added.");
  });
}

function renderSupplierDetails(container, id) {
  const supplier = suppliers.find((item) => item.id === id);
  if (!supplier) return renderSuppliers(container);
  document.getElementById("topbar-actions").innerHTML = admin()
    ? `<button class="stock-button secondary" id="update-supplier-button">Update supplier</button><button class="stock-button primary" id="evaluate-supplier-button">Evaluate performance</button>`
    : `<button class="stock-button secondary" id="back-suppliers">Back to suppliers</button>`;
  container.innerHTML = `<div class="module-page"><div class="module-heading"><div><span class="eyebrow">Supplier Module / ${supplier.id}</span><h2>${supplier.id} — ${escapeHtml(supplier.name)} <span class="status ${supplier.status === "Inactive" ? "inactive" : ""}">${supplier.status}</span></h2><p>${supplier.id} · Verified procurement partner profile</p></div></div>
    <div class="detail-grid"><section class="detail-card"><div class="detail-header"><div class="detail-title"><div class="detail-icon" aria-hidden="true"></div><div><h3>Supplier Information</h3><p>Verified procurement partner profile</p></div></div><span class="access-badge">ID: ${supplier.id}</span></div><div class="info-grid"><div class="info-box"><label>Contact Person</label><p>${escapeHtml(supplier.contact)}</p></div><div class="info-box"><label>Phone</label><p>${escapeHtml(supplier.phone)}</p></div><div class="info-box"><label>Email</label><p style="color:#0868c9;">${escapeHtml(supplier.email)}</p></div><div class="info-box"><label>Status</label><p><span class="status ${supplier.status === "Inactive" ? "inactive" : ""}">${supplier.status}</span></p></div><div class="info-box full"><label>Address</label><p>${escapeHtml(supplier.address)}</p></div></div><div class="map-placeholder">Puchong Industrial Hub · Selangor</div></section>
      <section class="detail-card rating-box"><div><div class="detail-header" style="padding:0;"><div class="detail-title"><div class="detail-icon" aria-hidden="true"></div><h3>Average Rating<br/>Summary</h3></div><span class="access-badge">Normal Rating Status</span></div><div class="rating-number">${supplier.rating ? supplier.rating.toFixed(1) : "—"} <span>/ 5.0</span></div><div>${supplier.rating ? stars(supplier.rating) : "No ratings yet"}</div><p class="helper">Based on ${supplier.orders.length} evaluated deliveries</p></div><div><div class="progress-row"><div class="progress-label"><span>On-Time Delivery</span><b>${supplier.rating ? (supplier.rating * 20).toFixed(1) : 0}%</b></div><div class="progress"><i style="width:${supplier.rating ? supplier.rating * 20 : 0}%;"></i></div></div><div class="progress-row"><div class="progress-label"><span>Goods Quality &amp; Packaging</span><b>${supplier.rating ? Math.max(0, supplier.rating * 20 - 2).toFixed(1) : 0}%</b></div><div class="progress"><i style="width:${supplier.rating ? Math.max(0, supplier.rating * 20 - 2) : 0}%;"></i></div></div></div></section></div>
    <section class="detail-card history"><div class="detail-header" style="padding:0 0 12px;"><div><h3>Purchase &amp; Supply History</h3><p class="helper">Recent inbound stock transactions from ${escapeHtml(supplier.name)}</p></div><div class="search-control" style="max-width:260px;"><input placeholder="Filter by ID or goods..." /></div></div><div class="table-card" style="box-shadow:none;"><table class="data-table"><thead><tr><th>TransactionID</th><th>Goods</th><th>Quantity</th><th>Date</th><th>Evaluation Status</th></tr></thead><tbody>${supplier.orders.length ? supplier.orders.map((order) => `<tr><td class="link">${order.id}</td><td class="strong">${escapeHtml(order.goods)}</td><td>${order.quantity}</td><td>${order.date}</td><td><span class="status ${order.rating.startsWith("Pending") ? "low" : ""}">${order.rating}</span></td></tr>`).join("") : `<tr><td colspan="5" class="empty-state">No purchase history available.</td></tr>`}</tbody></table></div></section>
  </div>`;
  document.getElementById("update-supplier-button")?.addEventListener("click", () => renderUpdateSupplier(container, supplier.id));
  document.getElementById("evaluate-supplier-button")?.addEventListener("click", () => renderEvaluation(container, supplier.id));
  document.getElementById("back-suppliers")?.addEventListener("click", () => renderSuppliers(container));
}

function renderUpdateSupplier(container, id) {
  if (!admin()) return renderSupplierDetails(container, id);
  const supplier = suppliers.find((item) => item.id === id);
  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-supplier-details">Back to supplier</button>`;
  container.innerHTML = `<div class="module-page"><div class="module-heading"><div><span class="eyebrow">Supplier Module / ${supplier.id} /</span><h2>Update Supplier</h2></div><span class="access-badge">Active Record</span></div><div class="form-shell"><form class="form-card" id="update-supplier-form"><div class="subtle-card" style="margin-bottom:18px;"><strong>${escapeHtml(supplier.name)}</strong><span class="status" style="float:right;">${supplier.status}</span></div><div class="form-grid"><div><label class="form-label">Supplier ID</label><input class="stock-input" value="${supplier.id}" readonly /></div><div><label class="form-label">Status</label><select class="stock-select" name="status"><option ${supplier.status === "Active" ? "selected" : ""}>Active</option><option ${supplier.status === "Inactive" ? "selected" : ""}>Inactive</option></select></div><div class="full"><label class="form-label">Supplier Name <em>*</em></label><input class="stock-input" name="name" value="${escapeHtml(supplier.name)}" required /></div><div><label class="form-label">Contact Person <em>*</em></label><input class="stock-input" name="contact" value="${escapeHtml(supplier.contact)}" required /></div><div><label class="form-label">Phone <em>*</em></label><input class="stock-input" name="phone" value="${escapeHtml(supplier.phone)}" required /></div><div class="full"><label class="form-label">Email <em>*</em></label><input class="stock-input" name="email" value="${escapeHtml(supplier.email)}" type="email" required /></div><div class="full"><label class="form-label">Address <em>*</em></label><textarea class="stock-textarea" name="address" required>${escapeHtml(supplier.address)}</textarea></div></div><div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-update-supplier">Cancel</button><button class="stock-button primary" type="submit">Update supplier</button></div></form><aside class="side-card"><h3>Fulfillment Health</h3><div class="metric-value" style="margin-top:20px;">${supplier.rating ? (supplier.rating * 20 + 6).toFixed(1) : "—"}%</div><p class="helper">On-time performance</p><div class="subtle-card" style="margin-top:20px;">Registered supplier details are validated before saving changes.</div></aside></div></div>`;
  document.getElementById("back-supplier-details").addEventListener("click", () => renderSupplierDetails(container, supplier.id));
  document.getElementById("cancel-update-supplier").addEventListener("click", () => renderSupplierDetails(container, supplier.id));
  container.querySelector("#update-supplier-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name")).trim();
    if (suppliers.some((item) => item.id !== supplier.id && item.name.toLowerCase() === name.toLowerCase())) return showToast("Supplier name already exists.");
    Object.assign(supplier, { name, contact: data.get("contact"), phone: data.get("phone"), email: data.get("email"), address: data.get("address"), status: data.get("status") });
    renderSupplierDetails(container, supplier.id);
    showToast(`Supplier ${supplier.id} updated successfully.`);
  });
}

function renderEvaluation(container, id) {
  if (!admin()) return renderSupplierDetails(container, id);
  const supplier = suppliers.find((item) => item.id === id);
  const pending = supplier.orders.find((order) => order.rating.startsWith("Pending"));
  let quality = 0;
  let delivery = 0;
  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-supplier-details">Back to supplier</button>`;
  container.innerHTML = `<div class="module-page"><div class="module-heading"><div><span class="eyebrow">Supplier Module / Performance Evaluation</span><h2>Supplier Performance Evaluation</h2></div><span class="access-badge">Admin Only</span></div>${supplier.rating < 2 ? `<div class="warning-banner"><span>Low supplier rating: ${supplier.id} average rating is ${supplier.rating.toFixed(1)} / 5 (below 2.0).<br/><small>Immediate procurement review recommended before the next purchase order.</small></span></div>` : ""}<div class="evaluation-layout"><section class="detail-card"><div class="detail-header" style="padding:0 0 4px;"><div><h3>Completed Supply Orders</h3><p class="helper">Select an unrated order to evaluate</p></div><span class="role">${supplier.orders.length} Orders</span></div><div class="order-list">${supplier.orders.map((order, index) => `<div class="order-item ${pending && order.id === pending.id ? "selected" : ""} ${order.rating.startsWith("Pending") ? "" : "muted"}" data-order-id="${order.id}"><span class="order-status ${order.rating.startsWith("Pending") ? "pending" : ""}">${order.rating.startsWith("Pending") ? "Unrated" : "Already Rated"}</span><strong>${order.id}</strong><small>${supplier.id} · ${order.date}</small></div>`).join("")}</div></section><section class="detail-card"><div class="detail-header" style="padding:0 0 8px;"><div><h3>Evaluation form — <span style="color:#0868c9;">${pending?.id || "No Pending Order"}</span></h3><p class="helper">Score supplier quality and delivery performance</p></div><span class="role">EvaluationID E002</span></div>${pending ? `<div class="subtle-card"><b>Order manifest</b><br/>${escapeHtml(pending.quantity)} · ${escapeHtml(pending.goods)}<br/><small>${pending.date}</small></div><div class="rating-row"><div><h4>Quality rating</h4><p>Packaging integrity and item condition</p></div><div class="star-input" id="quality-stars">${[1,2,3,4,5].map((n) => `<button data-rating="quality" data-value="${n}">${n}</button>`).join("")}<span>0 / 5</span></div></div><div class="rating-row"><div><h4>Delivery speed rating</h4><p>On-time arrival and SLA compliance</p></div><div class="star-input" id="delivery-stars">${[1,2,3,4,5].map((n) => `<button data-rating="delivery" data-value="${n}">${n}</button>`).join("")}<span>0 / 5</span></div></div><div class="form-actions"><button id="submit-evaluation" class="stock-button primary">Submit evaluation</button></div>` : `<div class="subtle-card" style="margin-top:20px;">All completed supply orders have already been evaluated.</div>`}</section></div><section class="detail-card history"><div class="detail-header" style="padding:0 0 12px;"><div><h3>Evaluation history</h3><p class="helper">SupplierEvaluation records</p></div><span class="role">${supplier.orders.filter((order) => !order.rating.startsWith("Pending")).length} Records</span></div><div class="table-card" style="box-shadow:none;"><table class="data-table"><thead><tr><th>EvaluationID</th><th>SupplierID</th><th>TransactionID</th><th>UserID</th><th>Quality</th><th>Delivery Speed</th><th>Date</th></tr></thead><tbody><tr><td class="link">E001</td><td>${supplier.id}</td><td>T001</td><td>${currentUser().username}</td><td>5.0 / 5</td><td>4.0 / 5</td><td>2025-02-18</td></tr></tbody></table></div></section></div>`;
  document.getElementById("back-supplier-details").addEventListener("click", () => renderSupplierDetails(container, supplier.id));

  function setRating(type, value) {
    if (type === "quality") quality = value;
    if (type === "delivery") delivery = value;
    const target = document.getElementById(`${type}-stars`);
    target.querySelectorAll("button").forEach((button) => { button.classList.toggle("active", Number(button.dataset.value) <= value); });
    target.querySelector("span").textContent = `${value} / 5`;
  }
  container.querySelectorAll("[data-rating]").forEach((button) => button.addEventListener("click", () => setRating(button.dataset.rating, Number(button.dataset.value))));
  document.getElementById("submit-evaluation")?.addEventListener("click", () => {
    if (!quality || !delivery) return showToast("Please provide both ratings.");
    pending.rating = `Evaluated (${((quality + delivery) / 2).toFixed(1)} / 5)`;
    const evaluated = supplier.orders.filter((order) => !order.rating.startsWith("Pending"));
    supplier.rating = evaluated.reduce((sum, order) => sum + Number(order.rating.match(/([0-9.]+)\s\/\s5/)?.[1] || 0), 0) / evaluated.length;
    renderEvaluation(container, supplier.id);
    showToast("Supplier evaluation submitted.");
  });
}

function confirmDeactivateSupplier(container, supplier) {
  openModal("Deactivate supplier?", `<div class="confirm-icon" aria-hidden="true"></div><p class="modal-copy">This soft-delete action will set <strong>${escapeHtml(supplier.name)}</strong>'s status to <strong>Inactive</strong>. Historical purchase orders remain preserved.</p>${supplier.linkedGoods ? `<div class="modal-alert">Cannot deactivate supplier with linked goods.</div>` : ""}<div class="modal-actions"><button id="cancel-deactivate-supplier" class="stock-button secondary">Cancel</button><button id="confirm-deactivate-supplier" class="stock-button danger" ${supplier.linkedGoods ? "disabled" : ""}>Confirm deactivation</button></div>`);
  document.getElementById("cancel-deactivate-supplier").addEventListener("click", closeModal);
  document.getElementById("confirm-deactivate-supplier").addEventListener("click", () => { supplier.status = "Inactive"; closeModal(); renderSuppliers(container); showToast(`${supplier.name} deactivated.`); });
}
