# Inventory Management System — AMCS2194 Group 6

Three-tier web prototype: HTML/CSS/JavaScript, Node.js/Express, MySQL 8.0.16+.
This is the Goods & Warehouse integration branch, not the final merged team system.

## First installation (Windows / VS Code)

1. Start MySQL. In MySQL Workbench confirm **both `ims_db` and `stockroom` are new or empty**. Do not initialize an existing database. Back up first.
2. In MySQL Workbench, open and execute each entire SQL file in the following order. Check Action Output for errors after each file; stop if there is an error.
   - `database/01_create_database.sql`: team schema (`ims_db`) and creation of the separate `stockroom` database.
   - `database/goods_warehouse/02_goods_management.sql`: Stockroom goods details and support tables.
   - `database/goods_warehouse/03_warehouse_management.sql`: warehouse layout, racks/floors, allocations, views, audit records and one empty Main warehouse.
3. Optional: execute `database/04_sample_data.sql` **once**, immediately after all three required SQL files succeed on a new test database. It fills the initial warehouse with sample locations and goods; some physical dimensions are deliberately unset. Skip for an empty installation. Never run sample data on existing data. Team business tables are not populated by this sample.
4. Copy `.env.example` to `.env`, set local MySQL credentials and a strong random `SESSION_SECRET`. Keep the default database names unless the team explicitly changes the configuration and SQL. Do not share `.env`.
5. In VS Code PowerShell (project root), run:

   ```powershell
   npm.cmd install
   npm.cmd run setup:auth
   npm.cmd start
   ```

   `setup:auth` creates the single Admin account, prompting for a private password (12+ characters). Sign in at http://127.0.0.1:3000/. Do not use Live Server.

## Existing installations (RowsFix / DatabaseSetup / SimpleSetup, already through migration 12)

**Run no SQL.** Stop the server and back up both databases and your project. Preserve `.env`, `node_modules` and `.git`. Replace the old project source files and `database/` folder with the new ones; replace the old README files with this README (keep old files outside the project). Start with `npm.cmd start` and hard-refresh Ctrl+F5. Do not rerun `setup:auth` unless intentionally resetting the Admin password. Older installations missing migrations must be upgraded using the separately archived historical SQL, after checking their existing schemas.

## Project structure

```text
database/
  01_create_database.sql                    Team schema and database creation
  goods_warehouse/
    02_goods_management.sql                 Goods details and shared Stockroom support tables
    03_warehouse_management.sql             Layout, allocations, views and audit
  04_sample_data.sql                        Optional fresh test dataset
public/                  Team UI shell and modules
public/stockroom/        Working Goods / Warehouse frontend
server/                  Express routes, controllers and stockroom backend
scripts/setup-auth.js    Admin setup and role migration
tests/                   Automated tests
.env.example             Example configuration (no real secrets)
```

## Goods and Warehouse source guide

| Source | Responsibility |
| --- | --- |
| `public/js/modules/goods.js`, `warehouse.js` | Entry points that embed the working inventory screens in the team UI. |
| `public/stockroom/modules/goods/` | Goods form, inventory list, details and CRUD interactions. |
| `public/stockroom/modules/warehouse/warehouse.js` | Warehouse map, layout, capacity, allocation and administration. |
| `public/stockroom/modules/warehouse/editor-tools.js` | Selection, locking, duplication, rotation and alignment. |
| `public/stockroom/modules/warehouse/planner-tools.js` | Functional areas and map editing helpers. |
| `public/stockroom/modules/warehouse/resize-panel.js` | Floating physical-dimension editor. |
| `public/stockroom/shared/database.js` | Inventory API requests and shared data state. |
| `public/stockroom/shared/classification.js`, `planner-rules.js` | Shared classification and geometry rules. |
| `public/stockroom/shared/style.css`, `embed.css` | Inventory interface styling and embedded layout. |
| `server/stockroom/legacy_goods.js` | Active Goods API logic (the historical filename is retained to avoid changing imports). |
| `server/stockroom/legacy_warehouse.js` | Active Warehouse API logic, validation, allocations and audit. |
| `server/stockroom/routes.js`, `db.js` | Inventory API routes and database connection. |

The inventory HTML fragments are the editable source. Run `node public/stockroom/build.js` after changing them to regenerate `public/stockroom/index.html`. Use four spaces for indentation, separate CSS properties and SQL columns onto their own lines, and keep comments focused on responsibilities and validation rules. Existing identifiers and module paths have been retained.

## SQL ownership and dependencies

- `01_create_database.sql` retains all team tables, including the original `Goods`, `WarehouseLocation`, and `GoodsLocation` required by the team's `StockTransaction` foreign keys. These are not the live Stockroom inventory tables.
- `goods_warehouse/` groups the two working inventory modules. Step 02 creates `goods`, `id_sequence` (shared by both inventory modules), and the retained compatibility table `app_user`. Step 03 creates `warehouse`, `zone`, `rack`, `rack_level`, `goods_location`, and `warehouse_audit`, plus `v_goods_stock`, `v_goods_locations`, and `v_level_usage`. The views are in Step 03 because they depend on allocation/layout tables created there.
- Do not change table names or merge databases independently. The current application expects both schemas; inventory integration is a team task.

## Module boundaries and current limitations

- Goods and Warehouse use `/api/stockroom/` and the `stockroom` schema. The team login and Users use `ims_db`. Other team business tables and routes are retained, but this version does not claim Suppliers, Transactions, Reports or Feedback are fully implemented. Their stock records are not synchronized. Agree on the canonical Goods / location IDs and stock transaction logic before merging.
- Admin/Manager can edit goods, plan layout and manage allocations. Admin controls warehouse creation/deletion and accounts. Staff has read access to these inventory modules. Store/Retrieve/Move changes allocations, not company-wide total stock.
- Layout includes multiple warehouses, classification, capacity and available-space views, functional areas, resize panel, and shared Light/Dark theme. Volume estimates are not physical packing or safety certification. Unknown dimensions prevent new allocations until configured.
- Local development only: Express MemoryStore sessions and existing local database configuration are not a public-production deployment.

## Testing and GitHub

Run `npm.cmd run test:planner` for core non-HTTP tests; `node --test tests/warehouse-icons.test.js tests/theme.test.js tests/shell-theme.test.js` for icon/theme tests. With dependencies installed, `npm.cmd run test:auth` exercises HTTP authentication using test substitutes. Verify fresh MySQL setup, real browser interactions and live writes on a separate test database before submission.

Commit source, SQL and `.env.example` to a feature branch; do not commit `.env`, `node_modules`, database exports, private photos or the historical archive. Check staged changes before pushing. Do not overwrite teammates' work. Historical SQL and detailed release notes are provided in a separate backup archive, not needed for a fresh installation.
