const express = require("express");
const router = express.Router();
const controller = require("../controllers/goods.controller");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getGoods);
router.post("/", requireAdmin, controller.createGoods);
router.put("/:id", requireAdmin, controller.updateGoods);
router.delete("/:id", requireAdmin, controller.deactivateGoods);

module.exports = router;
