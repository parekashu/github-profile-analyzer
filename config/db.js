const mysql = require("mysql2/promise");

// ──────────────────────────────────────────
//  Connection Pool Configuration
//  Using a pool (not single connection) for
//  better performance under concurrent load.
// ──────────────────────────────────────────
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: parseInt(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "github_analyzer",
  waitForConnections: true,
  connectionLimit: 10,       // max simultaneous connections
  queueLimit: 0,             // unlimited queued requests
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  timezone: "+00:00",        // store all times in UTC
});

/**
 * Verifies the DB is reachable. Called once at startup.
 */
async function testConnection() {
  const connection = await pool.getConnection();
  console.log("✅ MySQL connected successfully");
  connection.release();
}

module.exports = { pool, testConnection };
