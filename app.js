const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");

const profileRoutes = require("./routes/profileRoutes");
const { errorHandler, notFound } = require("./middleware/errorHandler");

const app = express();

// ──────────────────────────────────────────
//  Security & Utility Middleware
// ──────────────────────────────────────────
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// HTTP request logger (skip in test env)
if (process.env.NODE_ENV !== "test") {
  app.use(morgan("dev"));
}

// ──────────────────────────────────────────
//  Global Rate Limiter
// ──────────────────────────────────────────
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many requests. Please try again after 15 minutes.",
  },
});
app.use("/api", limiter);

// ──────────────────────────────────────────
//  Health Check
// ──────────────────────────────────────────
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "GitHub Profile Analyzer API is running",
    version: "1.0.0",
    docs: "See README.md for full API documentation",
    endpoints: {
      analyze: "POST /api/profiles/:username/analyze",
      getAllProfiles: "GET /api/profiles",
      getProfile: "GET /api/profiles/:username",
      deleteProfile: "DELETE /api/profiles/:username",
      search: "GET /api/profiles/search?q=keyword",
      stats: "GET /api/stats",
    },
  });
});

// ──────────────────────────────────────────
//  API Routes
// ──────────────────────────────────────────
app.use("/api", profileRoutes);

// ──────────────────────────────────────────
//  Error Handling
// ──────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

module.exports = app;
