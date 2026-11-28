const express = require("express");
const router = express.Router();
const controller = require("../controllers/transactions.controller");
const { requireAuth } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getTransactions);
router.post("/", requireAuth, controller.createTransaction);
router.put("/:id", requireAuth, controller.updateTransaction);
router.delete("/:id", requireAuth, controller.deleteTransaction);
router.get("/report", requireAuth, controller.getReport);

module.exports = router;
