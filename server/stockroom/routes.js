// The original Goods/Warehouse API mounted under /api/stockroom.
// Keeps original transactions, optimistic concurrency and validation intact.
const express = require("express");
const {recordGoodsChange, recordWarehouseMove} = require("../services/inventory-history.service");
const { requireAuth, requireManager, requireAdmin } = require("../middleware/auth.middleware");
const db = require("./db");
const { verifyAdminPassword } = require("../middleware/reauth.middleware");
const { snapshot, changeGoods } = require("./legacy_goods");
const { changeLayout, moveGoods, createWarehouse, manageWarehouse, managementList } = require("./legacy_warehouse");
const router = express.Router();
router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

function handle(fn) {
    return async (req, res) => {
        try {
            await fn(req, res);
        }
        catch (e) {
            if (!e.status)
                console.error("Stockroom API error", e.code || e.name || "Unknown");
            res.status(e.status || 500).json({ error: e.status ? e.message : "Stockroom database operation failed. Check the server terminal." });
        }
    };
}
router.get("/health", requireAuth, handle(async (req, res) => {
    await db.query("SELECT 1");
    res.json({ status: "ok", database: process.env.DB_NAME || "ims_integration" });
}));
router.get("/goods", requireAuth, handle(async (req, res) => {
    const [rows] = await db.query("SELECT goods_id,name,category,total_qty,unit,safety_status,low_stock_threshold FROM goods WHERE is_active=TRUE ORDER BY goods_id");
    res.json(rows);
}));

function warehouseId(req) {
    if (req.query.warehouseId === undefined)
        return undefined;
    const id = Number(req.query.warehouseId);
    if (!Number.isSafeInteger(id) || id < 1) {
        const e = new Error('Invalid warehouse ID.');
        e.status = 400;
        throw e;
    }
    return id;
}
router.get("/snapshot", requireAuth, handle(async (req, res) => res.json(await snapshot(db, warehouseId(req)))));
router.get("/warehouses/manage", requireAdmin, handle(async (req, res) => res.json(await managementList(db))));
router.post("/warehouses", requireAdmin, handle(async (req, res) => res.status(201).json(await createWarehouse(db, req.body, req.user))));
router.patch("/warehouses/:id", requireAdmin, handle(async (req, res) => res.json(await manageWarehouse(db, Number(req.params.id), req.body, req.user, verifyAdminPassword))));
router.post("/goods", requireManager, handle(async (req, res) => res.status(201).json(await changeGoods(db, "create", null, req.body, req.user, recordGoodsChange))));
router.put("/goods/:id", requireManager, handle(async (req, res) => res.json(await changeGoods(db, "update", req.params.id, req.body, req.user, recordGoodsChange))));
router.delete("/goods/:id", requireManager, handle(async (req, res) => res.json(await changeGoods(db, "delete", req.params.id, req.body))));
router.put("/layout", requireManager, handle(async (req, res) => res.json(await changeLayout(db, req.body, warehouseId(req), req.user))));
router.post("/locations/move", requireManager, handle(async (req, res) => res.json(await moveGoods(db, req.body, warehouseId(req), req.user, recordWarehouseMove))));
module.exports = router;
