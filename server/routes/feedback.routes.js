const express = require("express");
const router = express.Router();
const controller = require("../controllers/feedback.controller");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");

router.get("/feedback", requireAdmin, controller.getFeedback);
router.post("/feedback", requireAuth, controller.createFeedback);
router.put("/feedback/:id", requireAdmin, controller.updateFeedback);
router.delete("/feedback/:id", requireAdmin, controller.deleteFeedback);

module.exports = router;
