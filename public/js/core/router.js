import { closeModal } from "./ui.js";
import { logout, getSessionUser } from "./auth.js";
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

let activeRoute;
function navigate(routeKey) {
  activeRoute=ROUTES[routeKey]?routeKey:"goods";
  routeKey=activeRoute;
  history.replaceState(null,"", "?route="+activeRoute);
  closeModal();
  const route = ROUTES[routeKey] || ROUTES.users;
  document.getElementById("page-title").textContent = route.title;
  document.getElementById("page-subtitle").textContent = route.subtitle;
  document.getElementById("topbar-actions").innerHTML = "";

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.route === routeKey);
  });

  const container = document.getElementById("view-container");
  document.querySelector(".main")?.classList.toggle("main--embedded", ["goods", "warehouse"].includes(routeKey));
  route.render(container);
}

document.getElementById("sidebar-nav").addEventListener("click", (e) => {
  const btn = e.target.closest(".nav-item");
  if (btn) navigate(btn.dataset.route);
});

document.getElementById("modal-close").addEventListener("click", closeModal);
document.getElementById("logout-btn").addEventListener("click", logout);

async function initialize() {
  const user=await getSessionUser();
  if (!user) {location.replace('/login.html');return;}
  document.getElementById('current-user-info').textContent=`${user.Username} · ${user.Role}`;
  document.querySelector('.app-shell').style.visibility='visible';
  navigate(new URLSearchParams(location.search).get('route') || 'goods');
  let busy=false;
  async function refreshIdentity(){
    if(busy)return;busy=true;
    try{
      const fresh=await getSessionUser();
      if(!fresh){location.replace('/login.html');return;}
      if(fresh.Role!==user.Role||fresh.UserID!==user.UserID||fresh.Username!==user.Username)location.reload();
    }finally{busy=false;}
  }
  setInterval(refreshIdentity,5000);
  window.addEventListener('focus',refreshIdentity);
}
initialize();
