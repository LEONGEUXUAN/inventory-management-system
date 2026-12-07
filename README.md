# Inventory Management System (AMCS2194 Group 6)

Three-tier web-based Inventory Management System built with **HTML / CSS / Vanilla JS** (Tier 1), **Node.js + Express** (Tier 2), and **MySQL** (Tier 3).

## Team Module Allocation

| Member | Modules In-Charge | Frontend Files | Backend Files |
| :--- | :--- | :--- | :--- |
| **Leong Eu Xuan** | User Module & Supplier Module (+ Performance Rating) | `public/js/modules/users.js`, `public/js/modules/suppliers.js` | User and supplier routes/controllers |
| **Lee Wen Tao** | Warehouse Location & Goods Management | `public/views/goods.html` / `goods.js`, `public/views/warehouse.html` / `warehouse.js` | Goods and warehouse routes/controllers/services |
| **Hoi Kar Kit** | Stock Transaction & Reporting + Feedback | `public/views/transactions.html` / `transactions.js`, `public/views/feedback.html` / `feedback.js` | Transaction and feedback routes/controllers/services |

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
   Open `http://localhost:3000/login.html` in your browser and sign in with `admin` / `admin123` or `staff` / `staff123`.

## Project Structure

```text
inventory-management-system/
├─ public/
│  ├─ css/
│  │  ├─ app.css                      # Shared styles in their original cascade order
│  │  ├─ login.css
│  │  └─ views.css                    # Iframe module styling
│  ├─ js/
│  │  ├─ router.js                    # Master shell routing
│  │  ├─ utils.js                     # API, auth, UI, and iframe helpers
│  │  └─ modules/                     # Native Users and Suppliers modules
│  ├─ views/                          # Iframe host, module pages, and static assets
│  │  ├─ host.html
│  │  ├─ host.js
│  │  ├─ shared-db.js
│  │  ├─ default.svg
│  │  ├─ {goods,warehouse,transactions,feedback}.html
│  │  └─ {goods,warehouse,transactions,feedback}.js
│  ├─ index.html
│  ├─ login.html
│  └─ logout.html
├─ server/
│  ├─ config/                         # MySQL connection pool
│  ├─ controllers/
│  ├─ middleware/
│  ├─ routes/
│  ├─ services/
│  │  ├─ goods.service.js
│  │  ├─ warehouse.service.js
│  │  ├─ transactions.service.js
│  │  └─ feedback.service.js
│  └─ app.js
├─ database/                          # MySQL schema and demo seed data
├─ .env.example                       # Sanitized environment variable template
├─ package.json
├─ package-lock.json
└─ README.md
```

The seeded test accounts are `admin` / `admin123` and `staff` / `staff123` after running both SQL files.
