-- ═══════════════════════════════════════════════════════════
--  GitHub Profile Analyzer — Database Schema
--  Engine : InnoDB  |  Charset: utf8mb4 (full Unicode + emoji)
-- ═══════════════════════════════════════════════════════════

CREATE DATABASE IF NOT EXISTS `github_analyzer`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `github_analyzer`;

-- ───────────────────────────────────────────────────────────
--  TABLE: github_profiles
--  One row per GitHub username. Re-analyzing does an
--  ON DUPLICATE KEY UPDATE (upsert) so data stays fresh.
-- ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS github_profiles (
  id                  INT UNSIGNED    NOT NULL AUTO_INCREMENT,

  -- Identity
  username            VARCHAR(39)     NOT NULL,
  name                VARCHAR(255)    DEFAULT NULL,
  bio                 TEXT            DEFAULT NULL,
  avatar_url          VARCHAR(512)    DEFAULT NULL,
  profile_url         VARCHAR(512)    DEFAULT NULL,

  -- Contact / Social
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
  average_repo_size   DECIMAL(10, 2)  NOT NULL DEFAULT 0.00,  -- KB
  most_starred_repo   VARCHAR(255)    DEFAULT NULL,
  most_starred_count  INT UNSIGNED    NOT NULL DEFAULT 0,
  top_languages       JSON            DEFAULT NULL,  -- e.g. ["JavaScript","Python"]
  activity_score      DECIMAL(8, 2)   NOT NULL DEFAULT 0.00,  -- 0–100

  -- Custom Score
  influence_score     DECIMAL(8, 2)   NOT NULL DEFAULT 0.00,  -- 0–∞ (practical max ~1000)

  -- Timestamps
  github_created_at   DATETIME        DEFAULT NULL,
  analyzed_at         DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                        ON UPDATE CURRENT_TIMESTAMP,

  -- ── Keys ────────────────────────────────
  PRIMARY KEY (id),
  UNIQUE  KEY uq_username       (username),
  INDEX       idx_influence     (influence_score),
  INDEX       idx_followers     (followers),
  INDEX       idx_total_stars   (total_stars),
  INDEX       idx_analyzed_at   (analyzed_at)

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;


-- ───────────────────────────────────────────────────────────
--  TABLE: profile_repositories
--  Stores individual repos for each analyzed profile.
--  Deleted and re-inserted on every re-analyze to stay fresh.
-- ───────────────────────────────────────────────────────────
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

  -- ── Keys ────────────────────────────────
  PRIMARY KEY (id),
  INDEX       idx_profile_id (profile_id),
  INDEX       idx_stars      (stars),

  CONSTRAINT fk_repo_profile
    FOREIGN KEY (profile_id)
    REFERENCES github_profiles(id)
    ON DELETE CASCADE   -- deleting a profile removes its repos automatically
    ON UPDATE CASCADE

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;


-- ═══════════════════════════════════════════════════════════
--  DESIGN NOTES
-- ═══════════════════════════════════════════════════════════
--
--  1. InnoDB is used (not MyISAM) for foreign key support
--     and ACID-compliant transactions.
--
--  2. utf8mb4 charset supports full Unicode including emoji
--     (bio fields may contain them). utf8 in MySQL is 3-byte
--     only and would truncate 4-byte emoji characters.
--
--  3. top_languages is stored as JSON (MySQL 5.7.8+) rather
--     than a normalised junction table for simplicity, since
--     it is always read and written as a unit.
--
--  4. ON DELETE CASCADE on profile_repositories means
--     a single DELETE on github_profiles automatically
--     removes all child repo rows — no application-layer
--     cleanup needed.
--
--  5. Indexes on influence_score, followers, and total_stars
--     support the common sort operations without full scans.
