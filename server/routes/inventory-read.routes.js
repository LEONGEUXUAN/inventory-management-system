const express = require("express");
const router = express.Router();
const pool = require("../config/db");
const { requireAuth } = require("../middleware/auth.middleware");
const { tx, readSnapshot } = require("../stockroom/legacy_goods");
router.get("/snapshot", requireAuth, async (req,res,next) => {
    try {
        const data = await tx(pool, async c => {
            const base = await readSnapshot(c);
            const layouts = [base.layout];
            for (const wh of base.warehouses) {
                if (wh.id !== base.layout.warehouseId) layouts.push((await readSnapshot(c,wh.id)).layout);
            }
            base.layout.zones = layouts.flatMap(l => l.zones.map(z => ({...z,name: base.warehouses.find(w=>w.id===l.warehouseId).name+" / "+z.name})));
            base.layout.racks = layouts.flatMap(l => l.racks);
            return base;
        });
        res.json(data);
    } catch (error) { next(error); }
});
module.exports = router;
