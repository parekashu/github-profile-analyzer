const { analyzeGitHubProfile, invalidateCache } = require("../services/githubService");
const {
  upsertProfile,
  getAllProfiles,
  getProfileByUsername,
  deleteProfileByUsername,
  getGlobalStats,
} = require("../models/profileModel");

// ──────────────────────────────────────────────────────
//  POST /api/profiles/:username/analyze
//
//  1. Fetch fresh data from GitHub API
//  2. Compute all metrics & scores
//  3. Upsert into MySQL (create or overwrite)
//  4. Return the stored profile
// ──────────────────────────────────────────────────────
async function analyzeProfile(req, res, next) {
  try {
    const { username } = req.params;

    // Basic username validation (GitHub rules)
    if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/.test(username)) {
      return res.status(400).json({
        success: false,
        error:
          "Invalid GitHub username format. Usernames may only contain alphanumeric characters or hyphens and cannot begin or end with a hyphen.",
      });
    }

    // Analyze via GitHub API (uses cache if hot)
    const analysisData = await analyzeGitHubProfile(username);

    // Persist to MySQL
    const profileId = await upsertProfile(analysisData);

    // Fetch full stored record to return
    const savedProfile = await getProfileByUsername(username);

    return res.status(200).json({
      success: true,
      message: `Profile '${username}' analyzed and saved successfully`,
      fromCache: analysisData.fromCache,
      data: savedProfile,
    });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────────────
//  GET /api/profiles
//  Query params: page, limit, sortBy, order, q (search)
// ──────────────────────────────────────────────────────
async function getAllProfilesHandler(req, res, next) {
  try {
    const {
      page = 1,
      limit = 10,
      sortBy = "analyzed_at",
      order = "DESC",
      q: search = "",
    } = req.query;

    const result = await getAllProfiles({
      page: parseInt(page),
      limit: parseInt(limit),
      sortBy,
      order,
      search,
    });

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────────────
//  GET /api/profiles/:username
// ──────────────────────────────────────────────────────
async function getSingleProfile(req, res, next) {
  try {
    const { username } = req.params;
    const profile = await getProfileByUsername(username);

    if (!profile) {
      return res.status(404).json({
        success: false,
        error: `Profile '${username}' not found. Use POST /api/profiles/${username}/analyze to add it.`,
      });
    }

    return res.status(200).json({
      success: true,
      data: profile,
    });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────────────
//  DELETE /api/profiles/:username
// ──────────────────────────────────────────────────────
async function deleteProfile(req, res, next) {
  try {
    const { username } = req.params;
    const deleted = await deleteProfileByUsername(username);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: `Profile '${username}' not found in database.`,
      });
    }

    // Remove from in-memory cache too
    invalidateCache(username);

    return res.status(200).json({
      success: true,
      message: `Profile '${username}' deleted successfully.`,
    });
  } catch (err) {
    next(err);
  }
}

// ──────────────────────────────────────────────────────
//  GET /api/stats
// ──────────────────────────────────────────────────────
async function getStats(req, res, next) {
  try {
    const stats = await getGlobalStats();

    return res.status(200).json({
      success: true,
      data: stats,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  analyzeProfile,
  getAllProfilesHandler,
  getSingleProfile,
  deleteProfile,
  getStats,
};
