function errorHandler(err, req, res, next) {
  console.error("[Server Error]", err);
  const status = err.status || 500;
  res.status(status).json({
    error: status >= 500 ? "Server or database error. Check the server terminal." : err.message
  });
}

module.exports = errorHandler;
