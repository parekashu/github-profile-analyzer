# GitHub Profile Analyzer API

> A production-ready REST API that fetches public GitHub profile data, computes advanced developer metrics (including a custom **GitHub Influence Score**), and stores insights in a MySQL database.

Built with **Node.js · Express.js · MySQL · GitHub REST API**

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Architecture](#project-architecture)
- [Database Schema](#database-schema)
- [Installation](#installation)
- [Environment Variables](#environment-variables)
- [Database Setup](#database-setup)
- [Running the Server](#running-the-server)
- [API Documentation](#api-documentation)
- [GitHub Influence Score Formula](#github-influence-score-formula)
- [Deployment Guide](#deployment-guide)
- [Postman Collection](#postman-collection)

---

## Features

### Core
- Analyze any public GitHub username via the GitHub REST API
- Store and retrieve rich profile insights in MySQL
- Full CRUD operations on stored profiles

### Metrics Computed
| Category | Metrics |
|---|---|
| **Basic** | followers, following, public repos, public gists |
| **Advanced** | account age (days), total stars, total forks, avg repo size |
| **Intelligence** | most starred repo, top 5 languages, activity score, influence score |

### Bonus / Production Features
- **In-memory caching** (node-cache) — avoids redundant GitHub API calls
- **Upsert logic** — re-analyzing overwrites stale data, no duplicates
- **Pagination** — `page`, `limit` query params on list endpoint
- **Sorting** — sort by any metric (followers, stars, influence score, etc.)
- **Search** — filter profiles by username, name, or location
- **Rate limiting** — protects your API with express-rate-limit
- **Helmet** — HTTP security headers
- **Centralized error handling** — friendly error messages for all failure modes
- **DB transactions** — profile + repo rows saved atomically

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js ≥ 18 |
| Framework | Express.js |
| Database | MySQL 8 |
| ORM/Driver | mysql2 (promise API) |
| HTTP Client | Axios |
| Caching | node-cache |
| Security | helmet, express-rate-limit, cors |
| Dev Tools | nodemon, dotenv |

---

## Project Architecture

```
github-profile-analyzer/
├── server.js                  # Entry point — starts server after DB check
├── app.js                     # Express app — middleware, routes, error handlers
├── .env.example               # Environment variable template
├── schema.sql                 # Raw SQL for DB + table creation
├── postman_collection.json    # Importable Postman collection
│
├── config/
│   └── db.js                  # MySQL connection pool (mysql2)
│
├── routes/
│   └── profileRoutes.js       # Route definitions → controllers
│
├── controllers/
│   └── profileController.js   # Request/response handling & validation
│
├── services/
│   └── githubService.js       # GitHub API calls, metric computation, caching
│
├── models/
│   └── profileModel.js        # All SQL queries (upsert, select, delete, stats)
│
├── middleware/
│   └── errorHandler.js        # 404 handler + global error responder
│
└── utils/
    └── setupDatabase.js       # One-time DB + table creation script
```

### MVC Flow

```
HTTP Request
    │
    ▼
routes/profileRoutes.js      ← maps URL + method to a controller function
    │
    ▼
controllers/profileController.js  ← validates input, calls services/models, shapes response
    │
    ├──► services/githubService.js  ← talks to GitHub API, computes scores
    │
    └──► models/profileModel.js     ← runs SQL queries against MySQL
```

---

## Database Schema

Two tables. See `schema.sql` for the complete DDL with all indexes and constraints.

### `github_profiles`
Stores one row per analyzed username (upserted on re-analysis).

| Column | Type | Notes |
|---|---|---|
| id | INT UNSIGNED PK | Auto-increment |
| username | VARCHAR(39) UNIQUE | GitHub username |
| followers, following | INT UNSIGNED | Basic metrics |
| public_repos, public_gists | INT UNSIGNED | Basic metrics |
| account_age_days | INT UNSIGNED | Days since account creation |
| total_stars, total_forks | INT UNSIGNED | Across all repos |
| average_repo_size | DECIMAL(10,2) | KB, own repos only |
| most_starred_repo | VARCHAR(255) | Repo name |
| top_languages | JSON | `["JavaScript","Python",...]` |
| activity_score | DECIMAL(8,2) | 0–100 |
| influence_score | DECIMAL(8,2) | Custom formula |
| analyzed_at | DATETIME | When last analyzed |

### `profile_repositories`
Individual repo rows, linked to `github_profiles` via FK.  
`ON DELETE CASCADE` — deleting a profile auto-removes its repos.

---

## Installation

```bash
# 1. Clone the repository
git clone https://github.com/YOUR_USERNAME/github-profile-analyzer.git
cd github-profile-analyzer

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# Edit .env with your values
```

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | No | `3000` | Server port |
| `NODE_ENV` | No | `development` | Environment |
| `DB_HOST` | Yes | `localhost` | MySQL host |
| `DB_PORT` | No | `3306` | MySQL port |
| `DB_USER` | Yes | — | MySQL user |
| `DB_PASSWORD` | Yes | — | MySQL password |
| `DB_NAME` | Yes | `github_analyzer` | Database name |
| `GITHUB_TOKEN` | Recommended | — | Personal access token ([create one](https://github.com/settings/tokens)) |
| `CACHE_TTL` | No | `3600` | Cache duration in seconds |
| `RATE_LIMIT_WINDOW_MS` | No | `900000` | Rate limit window (ms) |
| `RATE_LIMIT_MAX_REQUESTS` | No | `100` | Max requests per window |

> **Why add a GitHub token?**  
> Without a token the GitHub API allows only **60 requests/hour** per IP. A token raises this to **5,000 requests/hour**. The token needs no special scopes — public data only.

---

## Database Setup

### Option A: Automated script (recommended)
```bash
node utils/setupDatabase.js
```

### Option B: Manual SQL
```bash
mysql -u root -p < schema.sql
```

---

## Running the Server

```bash
# Development (auto-restarts on file change)
npm run dev

# Production
npm start
```

---

## API Documentation

### Base URL
```
http://localhost:3000
```

---

### `POST /api/profiles/:username/analyze`

Fetches fresh data from GitHub, computes all metrics, and saves to MySQL.  
Safe to call multiple times — re-analyzes and overwrites stale data.

**Example**
```
POST /api/profiles/torvalds/analyze
```

**Response `200`**
```json
{
  "success": true,
  "message": "Profile 'torvalds' analyzed and saved successfully",
  "fromCache": false,
  "data": {
    "id": 1,
    "username": "torvalds",
    "name": "Linus Torvalds",
    "followers": 230000,
    "public_repos": 7,
    "total_stars": 200000,
    "total_forks": 58000,
    "account_age_days": 5478,
    "top_languages": ["C", "Perl", "Shell"],
    "activity_score": 42.50,
    "influence_score": 984.75,
    "most_starred_repo": "linux",
    "most_starred_count": 196000,
    "repositories": [ ... ]
  }
}
```

---

### `GET /api/profiles`

Returns all stored profiles with pagination and optional sorting/search.

**Query Parameters**
| Param | Type | Default | Description |
|---|---|---|---|
| `page` | integer | `1` | Page number |
| `limit` | integer | `10` | Results per page (max 100) |
| `sortBy` | string | `analyzed_at` | `followers`, `total_stars`, `influence_score`, `public_repos`, etc. |
| `order` | string | `DESC` | `ASC` or `DESC` |
| `q` | string | — | Search by username, name, or location |

**Example**
```
GET /api/profiles?sortBy=influence_score&order=DESC&page=1&limit=5
GET /api/profiles?q=linus
```

**Response `200`**
```json
{
  "success": true,
  "profiles": [ ... ],
  "pagination": {
    "total": 42,
    "page": 1,
    "limit": 5,
    "totalPages": 9
  }
}
```

---

### `GET /api/profiles/:username`

Returns one stored profile (with full repository list).

**Response `404`** if not yet analyzed.

---

### `DELETE /api/profiles/:username`

Removes the profile and all its repository rows (via `ON DELETE CASCADE`).  
Also invalidates the in-memory cache entry.

---

### `GET /api/stats`

Aggregated statistics across all stored profiles.

**Response `200`**
```json
{
  "success": true,
  "data": {
    "summary": {
      "total_profiles": 15,
      "total_stars": 1240000,
      "avg_influence_score": 312.44,
      "max_followers": 230000
    },
    "top_profiles_by_influence": [ ... ],
    "most_common_languages": [
      { "language": "JavaScript", "repo_count": 87 },
      { "language": "Python", "repo_count": 64 }
    ]
  }
}
```

---

### Error Responses

All errors follow this shape:
```json
{
  "success": false,
  "error": "Human-readable error message"
}
```

| Status | Meaning |
|---|---|
| 400 | Invalid username format |
| 404 | Profile or route not found |
| 429 | GitHub API rate limit exceeded |
| 500 | Internal server error |

---

## GitHub Influence Score Formula

A custom metric combining reach, output, social proof, and longevity.

```
Influence Score =
  min(followers, 10000)  × 2.0   ← social reach
+ min(total_stars, 5000) × 1.5   ← community appreciation
+ min(total_forks, 2000) × 1.0   ← practical reuse
+ min(public_repos, 200) × 0.5   ← breadth of work
+ min(public_gists, 100) × 0.2   ← sharing habit
+ min(account_age_days, 3650) × 0.05  ← longevity
+ activity_score         × 1.0   ← recent engagement
```

Caps prevent any single mega-metric (e.g. 1M followers) from dominating.  
Practical range: `0` (new empty account) → `~1000` (top 0.1% developers).

---

## Deployment Guide

### 1. Deploy Database on Railway

1. Go to [railway.app](https://railway.app) → New Project → Add MySQL
2. Copy the connection variables from the **Variables** tab
3. In Railway's MySQL service → **Query** tab, paste and run `schema.sql`

### 2. Deploy Backend on Render

1. Push your code to a GitHub repository
2. Go to [render.com](https://render.com) → New → Web Service
3. Connect your repository
4. Set:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
5. Add all environment variables from `.env.example` in the **Environment** section
6. Click **Deploy**

### 3. Environment Variables on Render

Copy all variables from `.env.example` and fill in the Railway MySQL values for `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.

---

## Postman Collection

Import `postman_collection.json` into Postman.  
Set the `base_url` collection variable to your server URL.

---

## License

MIT
