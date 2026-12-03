const express = require("express");
const router = express.Router();
const controller = require("../controllers/goods.controller");
const { requireAuth, requireManager } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getGoods);
router.post("/", requireManager, controller.createGoods);
router.put("/:id", requireManager, controller.updateGoods);
router.delete("/:id", requireManager, controller.deactivateGoods);

module.exports = router;
