const express = require("express");
const router = express.Router();
const controller = require("../controllers/suppliers.controller");
const { requireAuth, requireManager } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getSuppliers);
router.get("/:id", requireAuth, controller.getSupplierById);
router.post("/", requireManager, controller.createSupplier);
router.put("/:id", requireManager, controller.updateSupplier);
router.delete("/:id", requireManager, controller.deactivateSupplier);

// Unique Feature: Supplier Performance Rating
router.get("/:id/evaluations", requireAuth, controller.getEvaluations);
router.post("/:id/evaluations", requireManager, controller.addEvaluation);

module.exports = router;
