const express = require("express");
const router = express.Router();
const controller = require("../controllers/feedback.controller");
const { requireAuth, requireManager } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getFeedback);
router.post("/", requireAuth, controller.createFeedback);
router.put("/:id", requireManager, controller.updateFeedback);
router.delete("/:id", requireManager, controller.deleteFeedback);

module.exports = router;
