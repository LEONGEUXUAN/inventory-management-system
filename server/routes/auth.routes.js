const express = require("express");
const router = express.Router();
const controller = require("../controllers/auth.controller");

router.post("/login", controller.login);
router.post("/logout", controller.logout);
router.get("/me", require("../middleware/auth.middleware").requireAuth, controller.me);

module.exports = router;
