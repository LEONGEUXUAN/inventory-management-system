const express = require("express");
const router = express.Router();
const controller = require("../controllers/users.controller");
const { requireAuth, requireAdmin } = require("../middleware/auth.middleware");

router.get("/", requireAuth, controller.getUsers);
router.post("/", requireAdmin, controller.createUser);
router.put("/:id", requireAdmin, controller.updateUser);
router.delete("/:id", requireAdmin, controller.deactivateUser);

module.exports = router;
