const express = require("express");
const router = express.Router();
const controller = require("../controllers/feedback.controller");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getFeedback);
router.post("/", requireAuth, controller.createFeedback);
router.put("/:id", requireAdmin, controller.updateFeedback);
router.delete("/:id", requireAdmin, controller.deleteFeedback);

module.exports = router;
