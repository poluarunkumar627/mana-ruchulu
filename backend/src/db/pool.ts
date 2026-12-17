import { Pool } from "pg";

export function createDatabase(connectionString: string): Pool {
  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: "mana-ruchulu-api",
  });

  pool.on("error", (error) => {
    console.error(JSON.stringify({
      event: "database_idle_client_error",
      message: error.message,
    }));
  });

  return pool;
}
