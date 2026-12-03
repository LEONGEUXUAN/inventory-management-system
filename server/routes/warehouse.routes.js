const express = require("express");
const router = express.Router();
const controller = require("../controllers/warehouse.controller");
const { requireAuth, requireManager } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getLocations);
router.post("/", requireManager, controller.createLocation);
router.put("/:id", requireManager, controller.updateLocation);
router.delete("/:id", requireManager, controller.deleteLocation);

module.exports = router;
