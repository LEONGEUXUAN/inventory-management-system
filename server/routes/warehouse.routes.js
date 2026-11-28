const express = require("express");
const router = express.Router();
const controller = require("../controllers/warehouse.controller");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getLocations);
router.post("/", requireAdmin, controller.createLocation);
router.put("/:id", requireAdmin, controller.updateLocation);
router.delete("/:id", requireAdmin, controller.deleteLocation);

module.exports = router;
