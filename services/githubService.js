const axios = require("axios");
const NodeCache = require("node-cache");

// ──────────────────────────────────────────
//  In-Memory Cache
//  Avoids hammering the GitHub API for the
//  same username within the TTL window.
// ──────────────────────────────────────────
const cache = new NodeCache({
  stdTTL: parseInt(process.env.CACHE_TTL) || 3600, // default: 1 hour
  checkperiod: 120,
  useClones: false,
});

// ──────────────────────────────────────────
//  Axios Instance
//  Attaches GitHub token & sets JSON headers.
// ──────────────────────────────────────────
const githubAPI = axios.create({
  baseURL: "https://api.github.com",
  headers: {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(process.env.GITHUB_TOKEN && {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
    }),
  },
  timeout: 10000,
});

// ──────────────────────────────────────────
//  Helper: Paginated Repo Fetcher
//  GitHub caps per_page at 100. We loop until
//  we have all repos (respects the limit you
//  set so tests don't take forever).
// ──────────────────────────────────────────
async function fetchAllRepos(username, maxPages = 10) {
  const repos = [];
  let page = 1;

  while (page <= maxPages) {
    const { data } = await githubAPI.get(`/users/${username}/repos`, {
      params: { per_page: 100, page, type: "owner", sort: "updated" },
    });

    repos.push(...data);
    if (data.length < 100) break; // last page
    page++;
  }

  return repos;
}

// ──────────────────────────────────────────
//  Core Analysis Function
// ──────────────────────────────────────────
async function analyzeGitHubProfile(username) {
  const cacheKey = `github:${username.toLowerCase()}`;

  // Return cached result if available
  const cached = cache.get(cacheKey);
  if (cached) {
    console.log(`📦 Cache hit for: ${username}`);
    return { ...cached, fromCache: true };
  }

  // ── 1. Fetch user profile ──────────────
  let userResponse;
  try {
    userResponse = await githubAPI.get(`/users/${username}`);
  } catch (err) {
    if (err.response?.status === 404) {
      const error = new Error(`GitHub user '${username}' not found`);
      error.statusCode = 404;
      throw error;
    }
    if (err.response?.status === 403) {
      const error = new Error(
        "GitHub API rate limit exceeded. Add a GITHUB_TOKEN in .env to increase limits."
      );
      error.statusCode = 429;
      throw error;
    }
    throw err;
  }

  const user = userResponse.data;

  // ── 2. Fetch all public repos ──────────
  const repos = await fetchAllRepos(username);

  // ── 3. Compute derived metrics ─────────

  // Account age in days
  const createdAt = new Date(user.created_at);
  const now = new Date();
  const accountAgeDays = Math.floor((now - createdAt) / (1000 * 60 * 60 * 24));

  // Stars & forks
  const totalStars = repos.reduce((sum, r) => sum + r.stargazers_count, 0);
  const totalForks = repos.reduce((sum, r) => sum + r.forks_count, 0);

  // Average repo size (KB)
  const ownRepos = repos.filter((r) => !r.fork);
  const averageRepoSize =
    ownRepos.length > 0
      ? ownRepos.reduce((sum, r) => sum + r.size, 0) / ownRepos.length
      : 0;

  // Most starred repo
  const mostStarredRepo = repos.reduce(
    (best, r) => (r.stargazers_count > (best?.stargazers_count ?? -1) ? r : best),
    null
  );

  // Language frequency map
  const languageMap = {};
  for (const repo of repos) {
    if (repo.language) {
      languageMap[repo.language] = (languageMap[repo.language] || 0) + 1;
    }
  }
  // Top 5 languages sorted by repo count
  const topLanguages = Object.entries(languageMap)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 5)
    .map(([lang]) => lang);

  // ── 4. Activity Score ──────────────────
  //
  //  A proxy for "how active is this developer?"
  //  Formula:
  //    - repos updated in last 30 days  → +3 each (max 30)
  //    - repos updated in last 90 days  → +1 each (max 20)
  //    - non-fork repos                 → +0.5 each (max 25)
  //    - has pinned/large repos (size>500KB) → +5 each (max 25)
  //
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

  let activityScore = 0;
  let recentCount30 = 0;
  let recentCount90 = 0;

  for (const repo of repos) {
    const updatedAt = new Date(repo.updated_at);
    if (updatedAt >= thirtyDaysAgo) recentCount30++;
    else if (updatedAt >= ninetyDaysAgo) recentCount90++;
  }

  activityScore += Math.min(recentCount30 * 3, 30);
  activityScore += Math.min(recentCount90 * 1, 20);
  activityScore += Math.min(ownRepos.length * 0.5, 25);
  const largeRepos = repos.filter((r) => r.size > 500).length;
  activityScore += Math.min(largeRepos * 5, 25);
  activityScore = parseFloat(activityScore.toFixed(2));

  // ── 5. GitHub Influence Score ──────────
  //
  //  Custom formula that combines reach, output,
  //  social proof, and longevity. Max: ~1000.
  //
  //  Component       Weight   Rationale
  //  ─────────────── ──────   ────────────────────────────────
  //  Followers       ×2.0     Direct social proof
  //  Total Stars     ×1.5     Community appreciation of work
  //  Total Forks     ×1.0     Practical utility / reuse
  //  Public Repos    ×0.5     Breadth of contribution
  //  Public Gists    ×0.2     Small but shows sharing habit
  //  Account Age     ×0.05    Longevity / trustworthiness
  //  Activity Score  ×1.0     Recent engagement
  //
  //  All components are capped to prevent a single
  //  metric (e.g. 100k followers) from dominating.
  //
  const influenceScore = parseFloat(
    (
      Math.min(user.followers, 10000) * 2.0 +
      Math.min(totalStars, 5000) * 1.5 +
      Math.min(totalForks, 2000) * 1.0 +
      Math.min(user.public_repos, 200) * 0.5 +
      Math.min(user.public_gists, 100) * 0.2 +
      Math.min(accountAgeDays, 3650) * 0.05 +
      activityScore * 1.0
    ).toFixed(2)
  );

  // ── 6. Assemble result object ──────────
  const result = {
    // Raw GitHub fields
    username: user.login,
    name: user.name || null,
    bio: user.bio || null,
    avatar_url: user.avatar_url,
    profile_url: user.html_url,
    company: user.company || null,
    location: user.location || null,
    blog: user.blog || null,
    email: user.email || null,
    twitter_username: user.twitter_username || null,
    hireable: user.hireable ?? null,

    // Basic metrics
    followers: user.followers,
    following: user.following,
    public_repos: user.public_repos,
    public_gists: user.public_gists,

    // Advanced metrics
    account_age_days: accountAgeDays,
    total_stars: totalStars,
    total_forks: totalForks,
    average_repo_size: parseFloat(averageRepoSize.toFixed(2)),
    most_starred_repo: mostStarredRepo?.name || null,
    most_starred_count: mostStarredRepo?.stargazers_count || 0,
    top_languages: topLanguages,
    activity_score: activityScore,
    influence_score: influenceScore,

    // Dates
    github_created_at: user.created_at,

    // Full repo list (stored separately in DB)
    repositories: repos.map((r) => ({
      repo_name: r.name,
      description: r.description || null,
      language: r.language || null,
      stars: r.stargazers_count,
      forks: r.forks_count,
      size_kb: r.size,
      is_fork: r.fork ? 1 : 0,
      repo_url: r.html_url,
      created_at: r.created_at,
      updated_at: r.updated_at,
    })),
  };

  // Cache the result
  cache.set(cacheKey, result);
  console.log(`🔍 Analyzed GitHub profile: ${username}`);

  return { ...result, fromCache: false };
}

/**
 * Manually invalidate cache for a username.
 * Called when a profile is deleted from the DB.
 */
function invalidateCache(username) {
  cache.del(`github:${username.toLowerCase()}`);
}

module.exports = { analyzeGitHubProfile, invalidateCache };
