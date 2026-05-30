/**
 * middleware/errorHandler.js
 *
 * Two middleware functions:
 *  - notFound   → catches requests to undefined routes (404)
 *  - errorHandler → centralised error responder for all thrown errors
 */

function notFound(req, res, next) {
  res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`,
    availableRoutes: [
      "POST   /api/profiles/:username/analyze",
      "GET    /api/profiles",
      "GET    /api/profiles/:username",
      "DELETE /api/profiles/:username",
      "GET    /api/stats",
    ],
  });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Log full error in dev; suppress stack in prod
  if (process.env.NODE_ENV !== "production") {
    console.error("❌ Error:", err);
  } else {
    console.error(`❌ ${err.message}`);
  }

  // Custom status code attached by service layer
  const statusCode = err.statusCode || 500;

  // Map common Axios / MySQL errors to friendly messages
  let message = err.message || "Internal server error";

  if (err.code === "ECONNREFUSED") {
    message = "Database connection refused. Is MySQL running?";
  } else if (err.code === "ER_ACCESS_DENIED_ERROR") {
    message = "Database access denied. Check DB_USER and DB_PASSWORD.";
  } else if (err.code === "ENOTFOUND") {
    message = "Could not reach GitHub API. Check your internet connection.";
  } else if (err.response?.status === 403) {
    message =
      "GitHub API rate limit exceeded. Add a personal access token in .env (GITHUB_TOKEN).";
  }

  res.status(statusCode).json({
    success: false,
    error: message,
    ...(process.env.NODE_ENV !== "production" && { stack: err.stack }),
  });
}

module.exports = { notFound, errorHandler };
