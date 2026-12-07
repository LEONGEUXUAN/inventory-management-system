import { api } from "../core/api.js";
import { getCachedUser } from "../core/auth.js";
import { closeModal, escapeHtml, openModal, setInlineError, showToast } from "../core/ui.js";

const LOW_RATING_THRESHOLD = 2.0;
const PHONE_PATTERN = "\\+?[0-9\\- ]{7,20}";

function currentUser() {
  return getCachedUser() || { role: "Staff" };
}

function isAdmin() {
  return currentUser().role === "Admin";
}

function ratingIsLow(supplier) {
  return supplier.averageRating !== null && supplier.averageRating < LOW_RATING_THRESHOLD;
}

function ratingText(value) {
  return value === null || value === undefined ? "—" : Number(value).toFixed(1);
}

function stars(value) {
  return value === null || value === undefined ? "No ratings yet" : `★ ${Number(value).toFixed(1)} / 5`;
}

function renderError(container, message) {
  container.innerHTML = `<div class="module-page"><div class="error-text" role="alert">${escapeHtml(message)}</div></div>`;
  showToast(message, "error");
}

function supplierRow(supplier) {
  const low = ratingIsLow(supplier);
  const action = isAdmin()
    ? `<button class="action-link ${supplier.status === "Active" ? "danger" : ""}" data-supplier-action="${supplier.status === "Active" ? "deactivate" : "activate"}" data-supplier-id="${escapeHtml(supplier.id)}">${supplier.status === "Active" ? "Deactivate" : "Activate"}</button>`
    : `<span class="permission-note">View only</span>`;
  return `<tr>
    <td><button class="link" data-supplier-action="detail" data-supplier-id="${escapeHtml(supplier.id)}">${escapeHtml(supplier.id)}</button></td>
    <td class="strong">${escapeHtml(supplier.name)}</td>
    <td>${escapeHtml(supplier.contact)}</td>
    <td>${escapeHtml(supplier.phone)}</td>
    <td>${escapeHtml(supplier.email)}</td>
    <td>${ratingText(supplier.averageRating)} ${stars(supplier.averageRating)} ${low ? `<span class="status low">Low (&lt; 2.0)</span>` : ""}</td>
    <td><span class="status ${supplier.status === "Inactive" ? "inactive" : ""}">${escapeHtml(supplier.status)}</span></td>
    <td>${action}</td>
  </tr>`;
}

function confirmDeactivateSupplier(container, supplier) {
  const blocked = Number(supplier.linkedGoodsCount || 0) > 0;
  const reason = blocked ? "Cannot deactivate supplier with linked goods." : "";
  openModal("Deactivate supplier?", `<div class="confirm-icon" aria-hidden="true"></div><p class="modal-copy">This soft-delete action will set <strong>${escapeHtml(supplier.name)}</strong>'s status to <strong>Inactive</strong>.</p>${reason ? `<div class="modal-alert" role="alert">${reason}</div>` : ""}<div class="modal-actions"><button id="cancel-deactivate-supplier" class="stock-button secondary">Cancel</button><button id="confirm-deactivate-supplier" class="stock-button danger" ${blocked ? "disabled" : ""}>Confirm deactivation</button></div>`);
  document.getElementById("cancel-deactivate-supplier").addEventListener("click", closeModal);
  document.getElementById("confirm-deactivate-supplier").addEventListener("click", async () => {
    try {
      await api.del(`/api/suppliers/${encodeURIComponent(supplier.id)}`);
      closeModal();
      showToast(`${supplier.name} deactivated.`);
      await renderSuppliers(container);
    } catch (error) {
      showToast(error.message, "error");
    }
  });
}

function bindSupplierList(container, suppliers) {
  const body = container.querySelector("#supplier-table-body");
  const search = container.querySelector("#supplier-search");
  const status = container.querySelector("#supplier-status");

  function refresh() {
    const term = search.value.toLowerCase().trim();
    const filtered = suppliers.filter((supplier) => {
      const text = `${supplier.id} ${supplier.name} ${supplier.contact}`.toLowerCase();
      return (!term || text.includes(term)) && (!status.value || supplier.status === status.value);
    });
    body.innerHTML = filtered.length
      ? filtered.map(supplierRow).join("")
      : `<tr><td class="empty-state" colspan="8">No suppliers match the selected filters.</td></tr>`;
    bindRows();
  }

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
      button.addEventListener("click", async () => {
        const supplier = suppliers.find((item) => item.id === button.dataset.supplierId);
        if (!supplier) return;
        try {
          await api.put(`/api/suppliers/${encodeURIComponent(supplier.id)}`, { status: "Active" });
          showToast(`${supplier.name} is active again.`);
          await renderSuppliers(container);
        } catch (error) {
          showToast(error.message, "error");
        }
      });
    });
  }

  search.addEventListener("input", refresh);
  status.addEventListener("change", refresh);
  document.getElementById("add-supplier-button")?.addEventListener("click", () => renderAddSupplier(container));
  bindRows();
}

export async function renderSuppliers(container) {
  document.getElementById("topbar-actions").innerHTML = isAdmin()
    ? `<button id="add-supplier-button" class="stock-button primary">Add supplier</button>`
    : "";
  container.innerHTML = `<div class="module-page"><p class="helper">Loading suppliers…</p></div>`;

  try {
    const response = await api.get("/api/suppliers");
    const suppliers = response.data || [];
    const active = suppliers.filter((supplier) => supplier.status === "Active").length;
    const low = suppliers.filter(ratingIsLow).length;
    container.innerHTML = `<div class="module-page">
      <div class="module-heading"><div><span class="access-badge">PROCUREMENT DIRECTORY</span><span class="eyebrow" style="margin-left:10px;color:#687188;">Live database</span><h2>Suppliers</h2></div></div>
      <div class="stats-grid three">
        <div class="metric-card"><div class="metric-label">Total Suppliers</div><div class="metric-value">${suppliers.length}</div><div class="metric-note">Registered vendor accounts</div></div>
        <div class="metric-card"><div class="metric-label">Active Suppliers</div><div class="metric-value">${active}</div><div class="metric-note">${suppliers.length ? ((active / suppliers.length) * 100).toFixed(1) : 0}% Active</div></div>
        <div class="metric-card warning"><div class="metric-label">Low Rating Alerts</div><div class="metric-value">${low}</div><div class="metric-note" style="color:#b42318;">Below 2.0 / 5</div></div>
      </div>
      <div class="search-panel"><div class="search-control"><input id="supplier-search" placeholder="Search by SupplierID, supplier name, or contact person..." /></div><span style="font-size:12px;color:#596477;">Status:</span><select id="supplier-status"><option value="">All</option><option>Active</option><option>Inactive</option></select></div>
      <div class="table-card"><table class="data-table"><thead><tr><th>SupplierID</th><th>SupplierName</th><th>Contact Person</th><th>Phone</th><th>Email</th><th>Average Rating</th><th>Status</th><th>Actions</th></tr></thead><tbody id="supplier-table-body">${suppliers.map(supplierRow).join("")}</tbody></table></div>
    </div>`;
    bindSupplierList(container, suppliers);
  } catch (error) {
    renderError(container, error.message || "Unable to load suppliers.");
  }
}

function supplierFormMarkup(supplier = null) {
  return `<div class="form-grid">
    <div><label class="form-label">Supplier ID</label><input class="stock-input" value="${supplier ? escapeHtml(supplier.id) : "Generated by server"}" readonly /></div>
    <div><label class="form-label">Status <em>*</em></label><select class="stock-select" name="status" required><option ${!supplier || supplier.status === "Active" ? "selected" : ""}>Active</option><option ${supplier?.status === "Inactive" ? "selected" : ""}>Inactive</option></select></div>
    <div class="full"><label class="form-label">Supplier Name <em>*</em></label><input class="stock-input" name="name" value="${supplier ? escapeHtml(supplier.name) : ""}" maxlength="100" required /></div>
    <div><label class="form-label">Contact Person <em>*</em></label><input class="stock-input" name="contact" value="${supplier ? escapeHtml(supplier.contact) : ""}" maxlength="50" required /></div>
    <div><label class="form-label">Phone <em>*</em></label><input class="stock-input" name="phone" value="${supplier ? escapeHtml(supplier.phone) : ""}" pattern="${PHONE_PATTERN}" required /><div class="helper">Format: +60X-XXXXXXX</div></div>
    <div class="full"><label class="form-label">Email <em>*</em></label><input class="stock-input" name="email" value="${supplier ? escapeHtml(supplier.email) : ""}" type="email" required /></div>
    <div class="full"><label class="form-label">Address <em>*</em></label><textarea class="stock-textarea" name="address" required>${supplier ? escapeHtml(supplier.address) : ""}</textarea></div>
  </div>`;
}

function supplierPayload(form) {
  const data = new FormData(form);
  return {
    supplierName: String(data.get("name")).trim(),
    contactPerson: String(data.get("contact")).trim(),
    phone: String(data.get("phone")).trim(),
    email: String(data.get("email")).trim(),
    address: String(data.get("address")).trim(),
    status: data.get("status")
  };
}

function bindSupplierForm(container, form, submit) {
  const errorBox = form.querySelector("#supplier-form-error");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    setInlineError(errorBox, "");
    if (!form.reportValidity()) return;
    try {
      await submit(supplierPayload(form));
    } catch (error) {
      setInlineError(errorBox, error.message);
      showToast(error.message, "error");
    }
  });
}

function renderAddSupplier(container) {
  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-suppliers">Back to suppliers</button>`;
  container.innerHTML = `<div class="module-page"><div class="module-heading"><div><span class="eyebrow">Supplier Module /</span><h2>Add New Supplier</h2></div><span class="access-badge">ID generated by server</span></div><form class="form-card" id="add-supplier-form"><h4>Vendor Registration</h4><p class="form-intro">Fields marked with <b style="color:#d13b3b;">*</b> are required.</p>${supplierFormMarkup()}<div class="error-text" id="supplier-form-error" role="alert" aria-live="assertive" hidden></div><div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-add-supplier">Cancel</button><button class="stock-button primary" type="submit">Add supplier</button></div></form></div>`;
  document.getElementById("back-suppliers").addEventListener("click", () => renderSuppliers(container));
  document.getElementById("cancel-add-supplier").addEventListener("click", () => renderSuppliers(container));
  bindSupplierForm(container, document.getElementById("add-supplier-form"), async (payload) => {
    await api.post("/api/suppliers", payload);
    showToast("Supplier successfully added.");
    await renderSuppliers(container);
  });
}

async function renderSupplierDetails(container, id) {
  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-suppliers">Back to suppliers</button>`;
  container.innerHTML = `<div class="module-page"><p class="helper">Loading supplier…</p></div>`;
  try {
    const response = await api.get(`/api/suppliers/${encodeURIComponent(id)}`);
    const supplier = response.data;
    document.getElementById("topbar-actions").innerHTML = isAdmin()
      ? `<button class="stock-button secondary" id="update-supplier-button">Update supplier</button><button class="stock-button primary" id="evaluate-supplier-button">Evaluate performance</button>`
      : `<button class="stock-button secondary" id="back-suppliers">Back to suppliers</button>`;
    const low = ratingIsLow(supplier);
    const orderRows = supplier.orders.length
      ? supplier.orders.map((order) => `<tr><td class="link">${escapeHtml(order.id)}</td><td class="strong">${escapeHtml(order.goods)}</td><td>${order.quantity}</td><td>${escapeHtml(order.date)}</td><td><span class="status ${order.evaluated ? "" : "low"}">${order.evaluated ? "Evaluated" : "Pending Evaluation"}</span></td></tr>`).join("")
      : `<tr><td colspan="5" class="empty-state">No completed supply orders available.</td></tr>`;
    const historyRows = supplier.evaluations.length
      ? supplier.evaluations.map((evaluation) => `<tr><td>${escapeHtml(evaluation.evaluationId)}</td><td>${escapeHtml(evaluation.supplierId)}</td><td>${escapeHtml(evaluation.transactionId)}</td><td>${escapeHtml(evaluation.username || evaluation.userId)}</td><td>${evaluation.qualityRating} / 5</td><td>${evaluation.deliverySpeedRating} / 5</td><td>${escapeHtml(evaluation.date)}</td></tr>`).join("")
      : `<tr><td colspan="7" class="empty-state">No evaluations yet.</td></tr>`;
    container.innerHTML = `<div class="module-page"><div class="module-heading"><div><span class="eyebrow">Supplier Module / ${escapeHtml(supplier.id)}</span><h2>${escapeHtml(supplier.id)} — ${escapeHtml(supplier.name)} <span class="status ${supplier.status === "Inactive" ? "inactive" : ""}">${escapeHtml(supplier.status)}</span></h2><p>${escapeHtml(supplier.id)} · Live procurement partner profile</p></div></div>${low ? `<div class="warning-banner" role="alert">Low supplier rating: ${escapeHtml(supplier.id)} average rating is ${ratingText(supplier.averageRating)} / 5 (below 2.0).</div>` : ""}<div class="detail-grid"><section class="detail-card"><div class="detail-header"><div><h3>Supplier Information</h3><p>Live procurement partner profile</p></div></div><div class="info-grid"><div class="info-box"><label>Contact Person</label><p>${escapeHtml(supplier.contact)}</p></div><div class="info-box"><label>Phone</label><p>${escapeHtml(supplier.phone)}</p></div><div class="info-box"><label>Email</label><p>${escapeHtml(supplier.email)}</p></div><div class="info-box"><label>Status</label><p><span class="status ${supplier.status === "Inactive" ? "inactive" : ""}">${escapeHtml(supplier.status)}</span></p></div><div class="info-box full"><label>Address</label><p>${escapeHtml(supplier.address)}</p></div></div></section><section class="detail-card rating-box"><div><div class="detail-header" style="padding:0;"><div class="detail-title"><h3>Average Rating<br/>Summary</h3></div><span class="access-badge">${low ? "Low Rating" : "Normal Rating"}</span></div><div class="rating-number">${ratingText(supplier.averageRating)} <span>/ 5.0</span></div><div class="rating-stars">${stars(supplier.averageRating)}</div><p class="helper">Based on ${supplier.evaluationCount} evaluated deliveries</p></div></section></div><section class="detail-card history"><div class="detail-header" style="padding:0 0 12px;"><div><h3>Purchase &amp; Supply History</h3><p class="helper">Completed inbound Stock-in transactions</p></div></div><div class="table-card" style="box-shadow:none;"><table class="data-table"><thead><tr><th>TransactionID</th><th>Goods</th><th>Quantity</th><th>Date</th><th>Evaluation Status</th></tr></thead><tbody>${orderRows}</tbody></table></div></section><section class="detail-card history"><div class="detail-header" style="padding:0 0 12px;"><div><h3>Evaluation History</h3><p class="helper">SupplierEvaluation records</p></div></div><div class="table-card" style="box-shadow:none;"><table class="data-table"><thead><tr><th>EvaluationID</th><th>SupplierID</th><th>TransactionID</th><th>User</th><th>Quality</th><th>Delivery Speed</th><th>Date</th></tr></thead><tbody>${historyRows}</tbody></table></div></section></div>`;
    document.getElementById("back-suppliers")?.addEventListener("click", () => renderSuppliers(container));
    document.getElementById("update-supplier-button")?.addEventListener("click", () => renderUpdateSupplier(container, supplier));
    document.getElementById("evaluate-supplier-button")?.addEventListener("click", () => renderEvaluation(container, supplier.id));
  } catch (error) {
    renderError(container, error.message || "Unable to load supplier details.");
  }
}

function renderUpdateSupplier(container, supplier) {
  if (!isAdmin()) return renderSupplierDetails(container, supplier.id);
  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-supplier-details">Back to supplier</button>`;
  container.innerHTML = `<div class="module-page"><div class="module-heading"><div><span class="eyebrow">Supplier Module / ${escapeHtml(supplier.id)} /</span><h2>Update Supplier</h2></div></div><form class="form-card" id="update-supplier-form">${supplierFormMarkup(supplier)}<div class="error-text" id="supplier-form-error" role="alert" aria-live="assertive" hidden></div><div class="form-actions"><button type="button" class="stock-button secondary" id="cancel-update-supplier">Cancel</button><button class="stock-button primary" type="submit">Update supplier</button></div></form></div>`;
  document.getElementById("back-supplier-details").addEventListener("click", () => renderSupplierDetails(container, supplier.id));
  document.getElementById("cancel-update-supplier").addEventListener("click", () => renderSupplierDetails(container, supplier.id));
  bindSupplierForm(container, document.getElementById("update-supplier-form"), async (payload) => {
    await api.put(`/api/suppliers/${encodeURIComponent(supplier.id)}`, payload);
    showToast(`Supplier ${supplier.id} updated successfully.`);
    await renderSupplierDetails(container, supplier.id);
  });
}

async function renderEvaluation(container, id, selectedOrderId = null) {
  if (!isAdmin()) return renderSupplierDetails(container, id);
  document.getElementById("topbar-actions").innerHTML = `<button class="stock-button secondary" id="back-supplier-details">Back to supplier</button>`;
  container.innerHTML = `<div class="module-page"><p class="helper">Loading evaluations…</p></div>`;
  try {
    const response = await api.get(`/api/suppliers/${encodeURIComponent(id)}`);
    const supplier = response.data;
    const pendingOrders = supplier.orders.filter((order) => !order.evaluated);
    const selected = pendingOrders.find((order) => order.id === selectedOrderId) || pendingOrders[0] || null;
    const low = ratingIsLow(supplier);
    const orderList = supplier.orders.length
      ? supplier.orders.map((order) => `<button type="button" class="order-item ${selected?.id === order.id ? "selected" : ""} ${order.evaluated ? "muted" : ""}" data-order-id="${escapeHtml(order.id)}"><span class="order-status ${order.evaluated ? "" : "pending"}">${order.evaluated ? "Already Rated" : "Unrated"}</span><strong>${escapeHtml(order.id)}</strong><small>${escapeHtml(order.goods)} · ${escapeHtml(order.date)}</small></button>`).join("")
      : `<div class="subtle-card">No completed Stock-in orders are available.</div>`;
    const historyRows = supplier.evaluations.length
      ? supplier.evaluations.map((evaluation) => `<tr><td>${escapeHtml(evaluation.evaluationId)}</td><td>${escapeHtml(evaluation.transactionId)}</td><td>${escapeHtml(evaluation.username || evaluation.userId)}</td><td>${evaluation.qualityRating} / 5</td><td>${evaluation.deliverySpeedRating} / 5</td><td>${escapeHtml(evaluation.date)}</td></tr>`).join("")
      : `<tr><td colspan="6" class="empty-state">No evaluations yet.</td></tr>`;
    container.innerHTML = `<div class="module-page"><div class="module-heading"><div><span class="eyebrow">Supplier Module / Performance Evaluation</span><h2>Supplier Performance Evaluation</h2></div><span class="access-badge">Admin Only</span></div>${low ? `<div class="warning-banner" role="alert">Low supplier rating: ${ratingText(supplier.averageRating)} / 5 (below 2.0).</div>` : ""}<div class="evaluation-layout"><section class="detail-card"><div class="detail-header" style="padding:0 0 4px;"><div><h3>Completed Supply Orders</h3><p class="helper">Select any unrated order to evaluate</p></div><span class="role">${pendingOrders.length} Pending</span></div><div class="order-list">${orderList}</div></section><section class="detail-card">${selected ? `<div class="detail-header" style="padding:0 0 8px;"><div><h3>Evaluation form — <span style="color:#0868c9;">${escapeHtml(selected.id)}</span></h3><p class="helper">Score supplier quality and delivery performance</p></div></div><div class="subtle-card"><b>Order manifest</b><br/>${escapeHtml(selected.quantity)} units · ${escapeHtml(selected.goods)}<br/><small>${escapeHtml(selected.date)}</small></div><div class="rating-row"><div><h4>Quality rating</h4><p>Packaging integrity and item condition</p></div><div class="star-input" id="quality-stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-rating="quality" data-value="${n}">${n}</button>`).join("")}<span>0 / 5</span></div></div><div class="rating-row"><div><h4>Delivery speed rating</h4><p>On-time arrival and SLA compliance</p></div><div class="star-input" id="delivery-stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-rating="delivery" data-value="${n}">${n}</button>`).join("")}<span>0 / 5</span></div></div><div class="error-text" id="evaluation-error" role="alert" aria-live="assertive" hidden></div><div class="form-actions"><button id="submit-evaluation" class="stock-button primary">Submit evaluation</button></div>` : `<div class="subtle-card">All completed supply orders have already been evaluated.</div>`}</section></div><section class="detail-card history"><div class="detail-header" style="padding:0 0 12px;"><div><h3>Evaluation history</h3><p class="helper">SupplierEvaluation records</p></div><span class="role">${supplier.evaluations.length} Records</span></div><div class="table-card" style="box-shadow:none;"><table class="data-table"><thead><tr><th>EvaluationID</th><th>TransactionID</th><th>User</th><th>Quality</th><th>Delivery Speed</th><th>Date</th></tr></thead><tbody>${historyRows}</tbody></table></div></section></div>`;
    document.getElementById("back-supplier-details").addEventListener("click", () => renderSupplierDetails(container, id));
    container.querySelectorAll("[data-order-id]").forEach((button) => {
      button.addEventListener("click", () => {
        if (!supplier.orders.find((order) => order.id === button.dataset.orderId)?.evaluated) renderEvaluation(container, id, button.dataset.orderId);
      });
    });
    let quality = 0;
    let delivery = 0;
    function setRating(type, value) {
      if (type === "quality") quality = value;
      if (type === "delivery") delivery = value;
      const target = document.getElementById(`${type}-stars`);
      target.querySelectorAll("button").forEach((button) => button.classList.toggle("active", Number(button.dataset.value) <= value));
      target.querySelector("span").textContent = `${value} / 5`;
    }
    container.querySelectorAll("[data-rating]").forEach((button) => button.addEventListener("click", () => setRating(button.dataset.rating, Number(button.dataset.value))));
    document.getElementById("submit-evaluation")?.addEventListener("click", async () => {
      const errorBox = document.getElementById("evaluation-error");
      setInlineError(errorBox, "");
      if (!quality || !delivery) {
        const message = "Please provide both ratings.";
        setInlineError(errorBox, message);
        showToast(message, "error");
        return;
      }
      try {
        const result = await api.post(`/api/suppliers/${encodeURIComponent(id)}/evaluations`, { transactionId: selected.id, qualityRating: quality, deliverySpeedRating: delivery });
        showToast(result.lowRatingWarning ? "Evaluation submitted. Low supplier rating warning triggered." : "Supplier evaluation submitted.");
        await renderEvaluation(container, id);
      } catch (error) {
        setInlineError(errorBox, error.message);
        showToast(error.message, "error");
      }
    });
  } catch (error) {
    renderError(container, error.message || "Unable to load supplier evaluations.");
  }
}
