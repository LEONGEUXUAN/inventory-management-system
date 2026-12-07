function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  console.error("[Server Error]", err);
  const isReferencedRow = err.code === "ER_ROW_IS_REFERENCED_2" || Number(err.errno) === 1451;
  const status = isReferencedRow
    ? 409
    : Number(err.status) || (err.code === "ECONNREFUSED" ? 503 : 500);
  res.status(status).json({
    error: isReferencedRow
      ? "This record cannot be removed because it is still referenced by related records."
      : err.message || "Internal server error"
  });
}

module.exports = errorHandler;
