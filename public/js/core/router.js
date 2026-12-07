import { closeModal } from "./ui.js";
import { getSessionUser, logout } from "./auth.js";
import { renderUsers, renderUserProfile } from "../modules/users.js";
import { renderSuppliers } from "../modules/suppliers.js";
import { renderGoods } from "../modules/goods.js";
import { renderWarehouse } from "../modules/warehouse.js";
import { renderTransactions } from "../modules/transactions.js";
import { renderFeedback } from "../modules/feedback.js";

const ROUTES = {
  users: { title: "User Management", subtitle: "Manage system accounts and role permissions", render: renderUsers },
  suppliers: { title: "Suppliers", subtitle: "Vendor directory and performance ratings", render: renderSuppliers },
  profile: { title: "My Profile", subtitle: "Personal workspace", render: renderUserProfile },
  goods: { title: "Goods", subtitle: "Product catalog and low-stock monitoring", render: renderGoods },
  warehouse: { title: "Warehouses", subtitle: "Storage locations, coordinates, and capacity", render: renderWarehouse },
  transactions: { title: "Transactions & Reports", subtitle: "Stock-in, stock-out, and CSV reports", render: renderTransactions },
  feedback: { title: "Feedback", subtitle: "Submit and review system feedback", render: renderFeedback }
};

let sessionUser = null;
const ADMIN_ONLY_ROUTES = new Set(["users"]);

function applyNavPermissions(user) {
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.hidden = ADMIN_ONLY_ROUTES.has(button.dataset.route) && user.role !== "Admin";
  });
}

function navigate(routeKey) {
  const safeRouteKey = sessionUser && ADMIN_ONLY_ROUTES.has(routeKey) && sessionUser.role !== "Admin" ? "goods" : routeKey;
  const route = ROUTES[safeRouteKey] || ROUTES.goods;
  document.getElementById("page-title").textContent = route.title;
  document.getElementById("page-subtitle").textContent = route.subtitle;
  document.getElementById("topbar-actions").innerHTML = "";

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.route === safeRouteKey);
  });

  const container = document.getElementById("view-container");
  route.render(container);
}

function userInitials(username = "") {
  const parts = username.trim().split(/[\s_-]+/).filter(Boolean);
  if (parts.length > 1) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return username.trim().slice(0, 2).toUpperCase() || "--";
}

window.appNavigate = navigate;

document.getElementById("sidebar-nav").addEventListener("click", (e) => {
  const btn = e.target.closest(".nav-item");
  if (btn) navigate(btn.dataset.route);
});

document.getElementById("modal-close").addEventListener("click", closeModal);
document.getElementById("logout-btn").addEventListener("click", logout);
document.getElementById("topbar-logout").addEventListener("click", logout);
document.getElementById("profile-link").addEventListener("click", () => navigate("profile"));

getSessionUser().then((user) => {
  if (!user) {
    window.location.replace("/login.html");
    return;
  }

  sessionUser = user;
  applyNavPermissions(user);
  document.getElementById("current-user-info").textContent = `${user.username} · ${user.role}`;
  document.getElementById("profile-avatar").textContent = userInitials(user.username);
  navigate(user.role === "Admin" ? "users" : "goods");
});
