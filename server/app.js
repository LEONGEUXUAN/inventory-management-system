require("dotenv").config();
const path = require("path");
const express = require("express");
const session = require("express-session");
const crypto = require("node:crypto");
const errorHandler = require("./middleware/error.middleware");

const app = express();
const PORT = process.env.PORT || 3000;

// Core middleware
app.disable("x-powered-by");
app.use(express.json({ limit: "4mb" }));
app.use(
  session({
    secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 4 }
  })
);

// Serve static frontend files (Tier 1)
// Reject cross-origin browser writes; same-origin iframes share the session cookie.
app.use('/api', (req,res,next) => {
  if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
    const origin=req.get('Origin');
    if (req.get('Sec-Fetch-Site') === 'cross-site' || (origin && origin !== `${req.protocol}://${req.get('host')}`)) {
      return res.status(403).json({error:'Cross-origin request denied.'});
    }
  }
  res.set('Cache-Control','no-store');
  next();
});
app.use(express.static(path.join(__dirname, "../public")));

// API Routes (Tier 2)
app.use("/api/stockroom", require("./stockroom/routes"));
app.use("/api/auth", require("./routes/auth.routes"));
app.use("/api/users", require("./routes/users.routes"));
app.use("/api/suppliers", require("./routes/suppliers.routes"));
app.use("/api/goods", require("./routes/goods.routes"));
app.use("/api/warehouses", require("./routes/warehouse.routes"));
app.use("/api/transactions", require("./routes/transactions.routes"));
app.use("/api/feedback", require("./routes/feedback.routes"));

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Global error handler
app.use(errorHandler);

// Local development by default.
if (require.main === module) app.listen(PORT, process.env.HOST || "127.0.0.1", () => {
  console.log(`IMS server running at http://127.0.0.1:${PORT}`);
  console.log(`Goods/Warehouse workspace: http://127.0.0.1:${PORT}/?route=goods`);
});

module.exports = app;
