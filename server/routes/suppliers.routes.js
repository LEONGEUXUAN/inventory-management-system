const express = require("express");
const router = express.Router();
const controller = require("../controllers/suppliers.controller");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getSuppliers);
router.get("/:id", requireAuth, controller.getSupplierById);
router.post("/", requireAdmin, controller.createSupplier);
router.put("/:id", requireAdmin, controller.updateSupplier);
router.delete("/:id", requireAdmin, controller.deactivateSupplier);

// Unique Feature: Supplier Performance Rating
router.get("/:id/evaluations", requireAuth, controller.getEvaluations);
router.post("/:id/evaluations", requireAdmin, controller.addEvaluation);

module.exports = router;
