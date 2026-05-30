const express = require("express");
const router = express.Router();
const {
  analyzeProfile,
  getAllProfilesHandler,
  getSingleProfile,
  deleteProfile,
  getStats,
} = require("../controllers/profileController");

// ─────────────────────────────────────────────────────
//  ROUTE DEFINITIONS
//  Note: /profiles/search must be defined BEFORE
//  /profiles/:username to avoid 'search' being treated
//  as a username parameter.
// ─────────────────────────────────────────────────────

// Analyze (create/refresh) a GitHub profile
router.post("/profiles/:username/analyze", analyzeProfile);

// Get all profiles (with pagination, sorting, search)
// GET /api/profiles?page=1&limit=10&sortBy=followers&order=DESC&q=john
router.get("/profiles", getAllProfilesHandler);

// Get a single stored profile
router.get("/profiles/:username", getSingleProfile);

// Delete a stored profile
router.delete("/profiles/:username", deleteProfile);

// Global statistics across all stored profiles
router.get("/stats", getStats);

module.exports = router;
