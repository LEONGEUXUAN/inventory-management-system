# Inventory Management System (AMCS2194 Group 6)

Three-tier web-based Inventory Management System built with **HTML / CSS / Vanilla JS** (Tier 1), **Node.js + Express** (Tier 2), and **MySQL** (Tier 3).

## Team Module Allocation

| Member | Modules In-Charge | Frontend Files | Backend Files |
| :--- | :--- | :--- | :--- |
| **Leong Eu Xuan** | User Module & Supplier Module (+ Performance Rating) | `public/js/modules/users.js`, `suppliers.js` | `server/routes/users.routes.js`, `suppliers.routes.js` & controllers |
| **Lee Wen Tao** | Warehouse Location & Goods Management | `public/js/modules/warehouse.js`, `goods.js` | `server/routes/warehouse.routes.js`, `goods.routes.js` & controllers |
| **Hoi Kar Kit** | Stock Transaction & Reporting + Feedback | `public/js/modules/transactions.js`, `feedback.js` | `server/routes/transactions.routes.js`, `feedback.routes.js` & controllers |

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Setup MySQL database**
   - Run `database/01_schema.sql` in MySQL Workbench / CLI.
   - Run `database/02_seed_data.sql` to insert initial demo records.
3. **Configure environment variables**
   - Copy `.env.example` to `.env` and fill in your local MySQL credentials.
4. **Start the server**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.
