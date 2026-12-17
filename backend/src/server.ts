import "dotenv/config";
import { createApp } from "./app.js";
import { createAuthClient } from "./auth.js";
import { loadConfig } from "./config.js";
import { createDatabase } from "./db/pool.js";

const config = loadConfig();
const database = createDatabase(config.databaseUrl);
const authClient = createAuthClient(config);
const app = createApp(config, database, authClient);
const server = app.listen(config.port, "0.0.0.0", () => {
  console.log(JSON.stringify({
    event: "api_listening",
    port: config.port,
    environment: config.nodeEnv,
  }));
});

let shuttingDown = false;
const shutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(JSON.stringify({ event: "api_shutdown_started", signal }));
  server.close((error) => {
    if (error) {
      console.error(JSON.stringify({ event: "http_server_close_failed", message: error.message }));
      process.exitCode = 1;
    }
    void database.end().then(() => {
      console.log(JSON.stringify({ event: "api_shutdown_complete" }));
    }).catch((databaseError: unknown) => {
      console.error(JSON.stringify({
        event: "database_pool_close_failed",
        message: databaseError instanceof Error ? databaseError.message : "Unknown database error",
      }));
      process.exitCode = 1;
    });
  });
};

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
