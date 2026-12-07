const express = require("express");
const router = express.Router();
const controller = require("../controllers/users.controller");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getUsers);
router.get("/:id", requireAuth, controller.getUserById);
router.post("/", requireAdmin, controller.createUser);
router.put("/:id", requireAuth, controller.updateUser);
router.delete("/:id", requireAdmin, controller.deactivateUser);

module.exports = router;
