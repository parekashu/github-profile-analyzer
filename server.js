require("dotenv").config();
const app = require("./app");
const { testConnection } = require("./config/db");

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    // Verify database connection before accepting traffic
    await testConnection();

    app.listen(PORT, () => {
      console.log("─────────────────────────────────────────");
      console.log(`  GitHub Profile Analyzer API`);
      console.log(`  Server     : http://localhost:${PORT}`);
      console.log(`  Environment: ${process.env.NODE_ENV || "development"}`);
      console.log("─────────────────────────────────────────");
    });
  } catch (error) {
    console.error("❌ Failed to start server:", error.message);
    process.exit(1);
  }
}

startServer();
