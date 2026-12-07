function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  console.error("[Server Error]", err);
  const status = Number(err.status) || (err.code === "ECONNREFUSED" ? 503 : 500);
  res.status(status).json({
    error: err.message || "Internal server error"
  });
}

module.exports = errorHandler;
