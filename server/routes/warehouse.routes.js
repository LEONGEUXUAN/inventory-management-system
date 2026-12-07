const express = require("express");
const router = express.Router();
const controller = require("../controllers/warehouse.controller");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");

router.get("/layout", requireAuth, controller.getLayout);
router.get("/warehouse", requireAuth, controller.getLayout);
router.put("/layout", requireAdmin, controller.updateLayout);
router.post("/locations/move", requireAuth, controller.moveGoods);

module.exports = router;
