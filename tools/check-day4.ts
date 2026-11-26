import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import pg from "pg";
import { initializeDatabase } from "./init-db";
import { ApiClient, verifyHttp } from "../tests/http-smoke";

const configuration = parseEnv(await readFile(".env", "utf8"));
const connectionString = process.env.DATABASE_URL ?? configuration.DATABASE_URL;
if (!connectionString)
  throw new Error("DATABASE_URL is required; run npm run db:local");
const schema = `workflow_test_${Date.now()}`;
assert.match(schema, /^workflow_test_[0-9]+$/);
const root = new pg.Pool({ connectionString });
const database = new pg.Pool({
  connectionString,
  options: `-c search_path=${schema}`,
});
const base = "http://127.0.0.1:3104";
let server: ChildProcess | undefined,
  logs = "";
async function start() {
  server = spawn(process.execPath, [".output/server/index.mjs"], {
    windowsHide: true,
    env: {
      ...process.env,
      DATABASE_URL: connectionString,
      WORKFLOW_DB_SCHEMA: schema,
      PORT: "3104",
      HOST: "127.0.0.1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", (chunk: Buffer) => {
    logs += chunk.toString();
  });
  server.stderr?.on("data", (chunk: Buffer) => {
    logs += chunk.toString();
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null)
      throw new Error(`Test server stopped: ${logs}`);
    try {
      if ((await fetch(base + "/api/auth/session")).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Test server did not start");
}
async function stop() {
  if (server && server.exitCode === null) {
    const closed = once(server, "exit");
    server.kill();
    await closed;
  }
}
try {
  await root.query(`CREATE SCHEMA ${schema}`);
  await initializeDatabase(database);
  await start();
  const http = await verifyHttp(base, database);
  await stop();
  await start();
  const operator = new ApiClient(base);
  await operator.login("operator");
  assert.equal((await operator.request(http.createdId)).status, "closed");
  console.log("OK PostgreSQL data survived server restart");
  let browser: unknown;
  if (!process.argv.includes("--http-only")) {
    await database.query(
      "TRUNCATE sessions,request_events,comments,requests,users,customers,categories CASCADE",
    );
    await initializeDatabase(database);
    const { verifyBrowser } = await import("./test-ui");
    browser = await verifyBrowser(base);
  }
  await mkdir(".verification/day4", { recursive: true });
  await writeFile(
    ".verification/day4/report.json",
    JSON.stringify(
      {
        day: 4,
        testedAt: new Date().toISOString(),
        http,
        browser,
        persistedAfterRestart: true,
      },
      null,
      2,
    ),
  );
} finally {
  await stop();
  await database.end();
  await root.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await root.end();
}
