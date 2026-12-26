import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE IF NOT EXISTS project_thread_claims (
      thread_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      summary TEXT,
      claimed_paths_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS project_thread_claims_project_idx
      ON project_thread_claims (project_id)
  `;
  yield* sql`
    CREATE TABLE IF NOT EXISTS project_thread_inbox (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      from_thread_id TEXT NOT NULL,
      to_thread_id TEXT NOT NULL,
      broadcast INTEGER NOT NULL DEFAULT 0,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read_at TEXT
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS project_thread_inbox_recipient_idx
      ON project_thread_inbox (to_thread_id, read_at, created_at)
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS project_thread_inbox_project_idx
      ON project_thread_inbox (project_id, created_at)
  `;
});
