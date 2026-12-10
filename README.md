# Inventory Management System

AMCS2194 Group 6 · Three-tier inventory management web application.

The system provides a shared workspace for user and supplier management, goods and warehouse operations, stock transactions and reports, and feedback.

## Features

- Sign-in with session-based, role-protected access
- User and supplier management, including supplier performance ratings
- Goods and warehouse location management
- Stock transactions and reports
- Feedback submission and administration

## Technology

- HTML, CSS, and vanilla JavaScript
- Node.js and Express
- MySQL 8.0.16+

## Run Locally

Requirements: Node.js 18.11+, npm, and MySQL 8.0.16+.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env` from the example and add your local database password:

   ```powershell
   Copy-Item .env.example .env
   ```

   On macOS or Linux, use `cp .env.example .env`.

3. Initialize the database by running these files in order. The schema creates `ims_db`.

   ```bash
   mysql -u root -p < database/01_schema.sql
   mysql -u root -p < database/02_seed_data.sql
   ```

4. Start the server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000/login.html](http://localhost:3000/login.html). Use `npm start` to run without watch mode.

## Demo Sign-In

| Username | Password | Role |
| --- | --- | --- |
| `admin` | `admin123` | Admin |
| `staff` | `staff123` | Staff |

These accounts are for local demonstration. Do not use the sample credentials in a deployed environment.

## Project Structure

```text
database/                 MySQL schema and demo data
public/
  css/                    Application and view styles
  js/
    modules/              Overview, Users, and Suppliers
    router.js             Workspace navigation
    utils.js              Shared frontend helpers
  views/                  Goods, Warehouse, Transactions, Feedback, and iframe host
  index.html              Main workspace
  login.html
  logout.html
server/
  config/                 Database connection
  controllers/            Request handling
  middleware/             Authentication and error handling
  routes/                 API routes
  services/               Goods, Warehouse, Transactions, and Feedback services
  app.js                  Express entry point
.env.example
package.json
```

