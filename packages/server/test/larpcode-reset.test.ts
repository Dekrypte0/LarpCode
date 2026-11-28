import { expect } from "bun:test"
import { Database } from "@opencode/core/database/database"
import { Context, Effect } from "effect"
import { sql } from "drizzle-orm"
import { tmpdirScoped } from "../../core/test/fixture/tmpdir"
import { it } from "../../core/test/lib/effect"
import { serveRoutes } from "./fixture/routes"

it.live("shallow usage reset preserves session events and removes usage-only events", () =>
  Effect.gen(function* () {
    const dir = yield* tmpdirScoped("opencode-larpcode-reset-")
    const server = yield* serveRoutes({
      app: { version: "test" },
      database: { path: ":memory:" },
      config: { directory: dir.path, project: false, claude: false },
      models: { fetch: false, snapshot: false },
      fs: { filewatcher: false, fff: false },
    })
    const { db } = Context.get(server.context, Database.Service)

    yield* db.run(sql`INSERT INTO event_sequence (aggregate_id, seq) VALUES ('ses_reset_test', 2)`)
    yield* db.run(
      sql`INSERT INTO event (id, aggregate_id, seq, created, type, data)
          VALUES ('evt_step_ended', 'ses_reset_test', 1, 1, 'session.step.ended.1', '{}')`,
    )
    yield* db.run(
      sql`INSERT INTO event (id, aggregate_id, seq, created, type, data)
          VALUES ('evt_usage_recorded', 'ses_reset_test', 2, 2, 'session.usage.recorded.1', '{}')`,
    )

    const response = yield* Effect.promise(() =>
      server.fetch("http://opencode.local/_larpcode/reset-limits", { method: "POST" }),
    )
    expect(response.status).toBe(200)
    expect(yield* Effect.promise(() => response.json())).toMatchObject({ ok: true, deep: false })

    const rows = yield* db.all<{ type: string }>(sql`SELECT type FROM event WHERE aggregate_id = 'ses_reset_test'`)
    expect(rows.map((row) => row.type)).toEqual(["session.step.ended.1"])
  }),
)