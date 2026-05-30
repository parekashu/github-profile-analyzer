/**
 * utils/setupDatabase.js
 *
 * Run once with:  node utils/setupDatabase.js
 *
 * Creates the database (if it doesn't exist) and all required tables.
 * Safe to re-run — uses CREATE TABLE IF NOT EXISTS.
 */

require("dotenv").config({ path: "../.env" });
const mysql = require("mysql2/promise");

const DB_NAME = process.env.DB_NAME || "github_analyzer";

const CREATE_DATABASE = `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\``;

// ──────────────────────────────────────────
//  TABLE: github_profiles
//  Core profile snapshot. One row per username.
//  Re-analyzing overwrites the row (upsert).
// ──────────────────────────────────────────
const CREATE_PROFILES_TABLE = `
CREATE TABLE IF NOT EXISTS github_profiles (
  id                  INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  username            VARCHAR(39)     NOT NULL,           -- GitHub max is 39 chars
  name                VARCHAR(255)    DEFAULT NULL,
  bio                 TEXT            DEFAULT NULL,
  avatar_url          VARCHAR(512)    DEFAULT NULL,
  profile_url         VARCHAR(512)    DEFAULT NULL,
  company             VARCHAR(255)    DEFAULT NULL,
  location            VARCHAR(255)    DEFAULT NULL,
  blog                VARCHAR(512)    DEFAULT NULL,
  email               VARCHAR(255)    DEFAULT NULL,
  twitter_username    VARCHAR(255)    DEFAULT NULL,
  hireable            TINYINT(1)      DEFAULT NULL,

  -- Basic Metrics
  followers           INT UNSIGNED    NOT NULL DEFAULT 0,
  following           INT UNSIGNED    NOT NULL DEFAULT 0,
  public_repos        INT UNSIGNED    NOT NULL DEFAULT 0,
  public_gists        INT UNSIGNED    NOT NULL DEFAULT 0,

  -- Advanced Metrics
  account_age_days    INT UNSIGNED    NOT NULL DEFAULT 0,
  total_stars         INT UNSIGNED    NOT NULL DEFAULT 0,
  total_forks         INT UNSIGNED    NOT NULL DEFAULT 0,
  average_repo_size   DECIMAL(10, 2)  NOT NULL DEFAULT 0,
  most_starred_repo   VARCHAR(255)    DEFAULT NULL,
  most_starred_count  INT UNSIGNED    NOT NULL DEFAULT 0,
  top_languages       JSON            DEFAULT NULL,       -- ["JavaScript","Python",...]
  activity_score      DECIMAL(8, 2)   NOT NULL DEFAULT 0,

  -- Influence Score (custom formula — see githubService.js)
  influence_score     DECIMAL(8, 2)   NOT NULL DEFAULT 0,

  -- GitHub account creation date
  github_created_at   DATETIME        DEFAULT NULL,

  -- Housekeeping
  analyzed_at         DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uq_username (username),
  INDEX idx_influence_score (influence_score),
  INDEX idx_followers (followers),
  INDEX idx_total_stars (total_stars),
  INDEX idx_analyzed_at (analyzed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`;

// ──────────────────────────────────────────
//  TABLE: profile_repositories
//  Individual repo rows linked to a profile.
//  Rebuilt on every re-analyze.
// ──────────────────────────────────────────
const CREATE_REPOS_TABLE = `
CREATE TABLE IF NOT EXISTS profile_repositories (
  id              INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  profile_id      INT UNSIGNED    NOT NULL,
  repo_name       VARCHAR(255)    NOT NULL,
  description     TEXT            DEFAULT NULL,
  language        VARCHAR(100)    DEFAULT NULL,
  stars           INT UNSIGNED    NOT NULL DEFAULT 0,
  forks           INT UNSIGNED    NOT NULL DEFAULT 0,
  size_kb         INT UNSIGNED    NOT NULL DEFAULT 0,
  is_fork         TINYINT(1)      NOT NULL DEFAULT 0,
  repo_url        VARCHAR(512)    DEFAULT NULL,
  created_at      DATETIME        DEFAULT NULL,
  updated_at      DATETIME        DEFAULT NULL,

  PRIMARY KEY (id),
  INDEX idx_profile_id (profile_id),
  INDEX idx_stars (stars),
  CONSTRAINT fk_repo_profile
    FOREIGN KEY (profile_id) REFERENCES github_profiles(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`;

async function setup() {
  // Connect without specifying a DB first (so we can create it)
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: parseInt(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
  });

  try {
    console.log("🔧 Setting up database...\n");

    await connection.query(CREATE_DATABASE);
    console.log(`✅ Database '${DB_NAME}' ready`);

    await connection.query(`USE \`${DB_NAME}\``);

    await connection.query(CREATE_PROFILES_TABLE);
    console.log("✅ Table 'github_profiles' ready");

    await connection.query(CREATE_REPOS_TABLE);
    console.log("✅ Table 'profile_repositories' ready");

    console.log("\n🎉 Database setup complete! You can now start the server.");
  } catch (err) {
    console.error("❌ Setup failed:", err.message);
    process.exit(1);
  } finally {
    await connection.end();
  }
}

setup();
