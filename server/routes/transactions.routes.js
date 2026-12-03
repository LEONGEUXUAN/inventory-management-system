const express = require("express");
const router = express.Router();
const controller = require("../controllers/transactions.controller");
const { requireAuth, requireManager } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getTransactions);
router.post("/", requireAuth, controller.createTransaction);
router.put("/:id", requireManager, controller.updateTransaction);
router.delete("/:id", requireManager, controller.deleteTransaction);
router.get("/report", requireManager, controller.getReport);

module.exports = router;
