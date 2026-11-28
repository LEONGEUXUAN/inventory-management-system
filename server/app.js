require("dotenv").config();
const path = require("path");
const express = require("express");
const session = require("express-session");
const errorHandler = require("./middleware/error.middleware");

const app = express();
const PORT = process.env.PORT || 3000;

// Core middleware
app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET || "ims_dev_secret",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 4 }
  })
);

// Serve static frontend files (Tier 1)
app.use(express.static(path.join(__dirname, "../public")));

// API Routes (Tier 2)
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

app.listen(PORT, () => {
  console.log(`IMS server running at http://localhost:${PORT}`);
});
