require("dotenv").config();
const path = require("path");
const express = require("express");
const session = require("express-session");
const errorHandler = require("./middleware/error.middleware");

const app = express();
const PORT = process.env.PORT || 3000;

if (process.env.NODE_ENV === "production" && !process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET must be configured in production.");
}

const sessionSecret = process.env.SESSION_SECRET || "ims_dev_secret";

app.use(express.json());
app.use(
  session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 4
    }
  })
);

app.use(express.static(path.join(__dirname, "../public")));

app.use("/api/auth", require("./routes/auth.routes"));
app.use("/api/users", require("./routes/users.routes"));
app.use("/api/suppliers", require("./routes/suppliers.routes"));
app.use("/api", require("./routes/goods.routes"));
app.use("/api", require("./routes/warehouse.routes"));
app.use("/api", require("./routes/transactions.routes"));
app.use("/api", require("./routes/feedback.routes"));

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`IMS server running at http://localhost:${PORT}`);
});
