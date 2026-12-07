const express = require("express");
const router = express.Router();
const controller = require("../controllers/goods.controller");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");

router.get("/goods", requireAuth, controller.getGoods);
router.get("/snapshot", requireAuth, controller.getSnapshot);
router.post("/goods", requireAdmin, controller.createGoods);
router.put("/goods/:id", requireAdmin, controller.updateGoods);
router.delete("/goods/:id", requireAdmin, controller.deactivateGoods);

module.exports = router;
