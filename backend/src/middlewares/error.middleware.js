export function errorHandler(err, _req, res, _next) {
  console.error("[api] Error:", err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal server error",
  });
}
