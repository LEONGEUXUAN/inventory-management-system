const express = require("express");
const router = express.Router();
const controller = require("../controllers/transactions.controller");
const { requireAdmin } = require("../middleware/auth.middleware");

router.get("/transactions", requireAdmin, controller.getTransactions);
router.post("/transactions", requireAdmin, controller.createTransaction);
router.put("/transactions/:id", requireAdmin, controller.updateTransaction);
router.delete("/transactions/:id", requireAdmin, controller.deleteTransaction);
router.post("/transactions/bulk-delete", requireAdmin, controller.bulkDeleteTransactions);
router.get("/reports", requireAdmin, controller.getReports);
router.post("/reports", requireAdmin, controller.createReport);
router.delete("/reports/:id", requireAdmin, controller.deleteReport);

module.exports = router;
