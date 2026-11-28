import { closeModal } from "./ui.js";
import { logout } from "./auth.js";
import { renderUsers } from "../modules/users.js";
import { renderSuppliers } from "../modules/suppliers.js";
import { renderGoods } from "../modules/goods.js";
import { renderWarehouse } from "../modules/warehouse.js";
import { renderTransactions } from "../modules/transactions.js";
import { renderFeedback } from "../modules/feedback.js";

const ROUTES = {
  users: { title: "Users", subtitle: "Manage system accounts and role permissions", render: renderUsers },
  suppliers: { title: "Suppliers", subtitle: "Vendor directory and performance ratings", render: renderSuppliers },
  goods: { title: "Goods", subtitle: "Product catalog and low-stock monitoring", render: renderGoods },
  warehouse: { title: "Warehouses", subtitle: "Storage locations, coordinates, and capacity", render: renderWarehouse },
  transactions: { title: "Transactions & Reports", subtitle: "Stock-in, stock-out, and CSV reports", render: renderTransactions },
  feedback: { title: "Feedback", subtitle: "Submit and review system feedback", render: renderFeedback }
};

function navigate(routeKey) {
  const route = ROUTES[routeKey] || ROUTES.users;
  document.getElementById("page-title").textContent = route.title;
  document.getElementById("page-subtitle").textContent = route.subtitle;
  document.getElementById("topbar-actions").innerHTML = "";

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.route === routeKey);
  });

  const container = document.getElementById("view-container");
  route.render(container);
}

document.getElementById("sidebar-nav").addEventListener("click", (e) => {
  const btn = e.target.closest(".nav-item");
  if (btn) navigate(btn.dataset.route);
});

document.getElementById("modal-close").addEventListener("click", closeModal);
document.getElementById("logout-btn").addEventListener("click", logout);

navigate("users");
