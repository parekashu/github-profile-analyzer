const { pool } = require("../config/db");

// ──────────────────────────────────────────
//  Profile Model
//  All raw SQL lives here. Controllers never
//  touch the DB directly — clean separation.
// ──────────────────────────────────────────

/**
 * Upsert a profile + replace its repository rows.
 * Uses a transaction so either everything saves or nothing does.
 */
async function upsertProfile(data) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // INSERT or UPDATE profile row
    const profileSQL = `
      INSERT INTO github_profiles (
        username, name, bio, avatar_url, profile_url, company, location,
        blog, email, twitter_username, hireable,
        followers, following, public_repos, public_gists,
        account_age_days, total_stars, total_forks, average_repo_size,
        most_starred_repo, most_starred_count, top_languages,
        activity_score, influence_score, github_created_at, analyzed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        name              = VALUES(name),
        bio               = VALUES(bio),
        avatar_url        = VALUES(avatar_url),
        profile_url       = VALUES(profile_url),
        company           = VALUES(company),
        location          = VALUES(location),
        blog              = VALUES(blog),
        email             = VALUES(email),
        twitter_username  = VALUES(twitter_username),
        hireable          = VALUES(hireable),
        followers         = VALUES(followers),
        following         = VALUES(following),
        public_repos      = VALUES(public_repos),
        public_gists      = VALUES(public_gists),
        account_age_days  = VALUES(account_age_days),
        total_stars       = VALUES(total_stars),
        total_forks       = VALUES(total_forks),
        average_repo_size = VALUES(average_repo_size),
        most_starred_repo = VALUES(most_starred_repo),
        most_starred_count= VALUES(most_starred_count),
        top_languages     = VALUES(top_languages),
        activity_score    = VALUES(activity_score),
        influence_score   = VALUES(influence_score),
        github_created_at = VALUES(github_created_at),
        analyzed_at       = NOW()
    `;

    const profileValues = [
      data.username,
      data.name,
      data.bio,
      data.avatar_url,
      data.profile_url,
      data.company,
      data.location,
      data.blog,
      data.email,
      data.twitter_username,
      data.hireable,
      data.followers,
      data.following,
      data.public_repos,
      data.public_gists,
      data.account_age_days,
      data.total_stars,
      data.total_forks,
      data.average_repo_size,
      data.most_starred_repo,
      data.most_starred_count,
      JSON.stringify(data.top_languages),
      data.activity_score,
      data.influence_score,
      data.github_created_at,
    ];

    const [profileResult] = await connection.execute(profileSQL, profileValues);

    // Get the real profile ID (works for both INSERT and UPDATE)
    let profileId = profileResult.insertId;
    if (profileId === 0) {
      const [rows] = await connection.execute(
        "SELECT id FROM github_profiles WHERE username = ?",
        [data.username]
      );
      profileId = rows[0].id;
    }

    // Delete old repo rows and re-insert fresh ones
    await connection.execute(
      "DELETE FROM profile_repositories WHERE profile_id = ?",
      [profileId]
    );

    if (data.repositories && data.repositories.length > 0) {
      const repoSQL = `
        INSERT INTO profile_repositories
          (profile_id, repo_name, description, language, stars, forks,
           size_kb, is_fork, repo_url, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      for (const repo of data.repositories) {
        await connection.execute(repoSQL, [
          profileId,
          repo.repo_name,
          repo.description,
          repo.language,
          repo.stars,
          repo.forks,
          repo.size_kb,
          repo.is_fork,
          repo.repo_url,
          repo.created_at,
          repo.updated_at,
        ]);
      }
    }

    await connection.commit();
    return profileId;
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

/**
 * Get all profiles with optional pagination & sorting.
 */
async function getAllProfiles({
  page = 1,
  limit = 10,
  sortBy = "analyzed_at",
  order = "DESC",
  search = "",
} = {}) {
  const validSortFields = [
    "followers",
    "following",
    "public_repos",
    "total_stars",
    "total_forks",
    "influence_score",
    "activity_score",
    "analyzed_at",
    "account_age_days",
  ];
  const validOrders = ["ASC", "DESC"];

  // Sanitise inputs to prevent SQL injection in ORDER BY
  const sortField = validSortFields.includes(sortBy) ? sortBy : "analyzed_at";
  const sortOrder = validOrders.includes(order.toUpperCase())
    ? order.toUpperCase()
    : "DESC";

  const offset = (Math.max(1, page) - 1) * Math.max(1, limit);
  const safeLimit = Math.min(Math.max(1, limit), 100);

  let whereClause = "";
  const params = [];

  if (search) {
    whereClause = "WHERE username LIKE ? OR name LIKE ? OR location LIKE ?";
    const searchTerm = `%${search}%`;
    params.push(searchTerm, searchTerm, searchTerm);
  }

  const [rows] = await pool.execute(
    `SELECT * FROM github_profiles
     ${whereClause}
     ORDER BY ${sortField} ${sortOrder}
     LIMIT ${safeLimit} OFFSET ${offset}`,
    params
  );

  const [[{ total }]] = await pool.execute(
    `SELECT COUNT(*) AS total FROM github_profiles ${whereClause}`,
    params
  );

  return {
    profiles: rows.map(parseProfile),
    pagination: {
      total,
      page: parseInt(page),
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
}

/**
 * Get a single profile (with its repos) by username.
 */
async function getProfileByUsername(username) {
  const [rows] = await pool.execute(
    "SELECT * FROM github_profiles WHERE username = ?",
    [username]
  );

  if (rows.length === 0) return null;

  const profile = parseProfile(rows[0]);

  // Fetch associated repos
  const [repos] = await pool.execute(
    "SELECT * FROM profile_repositories WHERE profile_id = ? ORDER BY stars DESC",
    [profile.id]
  );

  profile.repositories = repos;
  return profile;
}

/**
 * Delete a profile (cascades to repositories via FK).
 */
async function deleteProfileByUsername(username) {
  const [result] = await pool.execute(
    "DELETE FROM github_profiles WHERE username = ?",
    [username]
  );
  return result.affectedRows > 0;
}

/**
 * Aggregate stats across all stored profiles.
 */
async function getGlobalStats() {
  const [[stats]] = await pool.execute(`
    SELECT
      COUNT(*)                        AS total_profiles,
      SUM(followers)                  AS total_followers,
      SUM(total_stars)                AS total_stars,
      AVG(influence_score)            AS avg_influence_score,
      AVG(followers)                  AS avg_followers,
      AVG(public_repos)               AS avg_public_repos,
      MAX(followers)                  AS max_followers,
      MAX(total_stars)                AS max_stars,
      MAX(influence_score)            AS max_influence_score,
      MIN(github_created_at)          AS oldest_account,
      MAX(analyzed_at)                AS last_analyzed
    FROM github_profiles
  `);

  const [topProfiles] = await pool.execute(`
    SELECT username, name, followers, total_stars, influence_score
    FROM github_profiles
    ORDER BY influence_score DESC
    LIMIT 5
  `);

  const [languageRows] = await pool.execute(`
    SELECT language, COUNT(*) AS repo_count
    FROM profile_repositories
    WHERE language IS NOT NULL
    GROUP BY language
    ORDER BY repo_count DESC
    LIMIT 10
  `);

  return {
    summary: {
      total_profiles: stats.total_profiles,
      total_followers: stats.total_followers,
      total_stars: stats.total_stars,
      avg_influence_score: parseFloat(
        (stats.avg_influence_score || 0).toFixed(2)
      ),
      avg_followers: parseFloat((stats.avg_followers || 0).toFixed(2)),
      avg_public_repos: parseFloat((stats.avg_public_repos || 0).toFixed(2)),
      max_followers: stats.max_followers,
      max_stars: stats.max_stars,
      max_influence_score: stats.max_influence_score,
      oldest_github_account: stats.oldest_account,
      last_analyzed: stats.last_analyzed,
    },
    top_profiles_by_influence: topProfiles,
    most_common_languages: languageRows,
  };
}

// ──────────────────────────────────────────
//  Internal helper: parse JSON columns
// ──────────────────────────────────────────
function parseProfile(row) {
  if (!row) return null;
  return {
    ...row,
    top_languages:
      typeof row.top_languages === "string"
        ? JSON.parse(row.top_languages)
        : row.top_languages || [],
  };
}

module.exports = {
  upsertProfile,
  getAllProfiles,
  getProfileByUsername,
  deleteProfileByUsername,
  getGlobalStats,
};
