# NutriTrace Conventions (for loop agents)

## Stack

| Layer | Tech |
|-------|------|
| Server | Express 5, better-sqlite3, DuckDB (analytics only) |
| Auth | JWT cookie + Bearer PAT (`nt_pat_` prefix) |
| Language | JavaScript (ESM), no TypeScript |
| Tests | None pre-existing. New tests: plain `node:test` in `mcp-server/test/`. |
| Lint | None configured |

## How the federation API works

- All `/api/v1/*` routes require `Authorization: Bearer <nt_pat_...>` header.
- `server/middleware/bearer-auth.js` → `bearerAuth` validates the token, attaches `req.apiUser` and `req.apiToken`.
- `requireScope('read:foods')` is a middleware factory — call after `bearerAuth` (applied globally in `server/routes/api/v1/index.js`, so sub-routers only need `requireScope`).
- New scopes must be added to `KNOWN_SCOPES` in `server/lib/api-tokens.js` or token creation silently drops them.

## How to add a new v1 entity route

1. Create `server/routes/api/v1/<entity>.js`. Copy structure from `foods.js`:
   - Import `Router`, `db`, `wrap`, `requireScope` from bearer-auth.
   - Define `_toWire(row)` — the stable wire shape.
   - GET `/` — list (scope: `read:<entity>`)
   - GET `/:id` — read one (scope: `read:<entity>`)
   - POST `/` — create (scope: `write:<entity>`) → 201 with created object
   - PUT `/:id` — update (scope: `write:<entity>`) → 200 with updated object
   - DELETE `/:id` — delete → 200 `{ ok: true }`
   - `export default router;`
2. Register in `server/routes/api/v1/index.js`.
3. Add scopes to `KNOWN_SCOPES` in `server/lib/api-tokens.js`.

## Database access pattern

Direct `better-sqlite3` — no ORM, no service layer:
```js
db.prepare('SELECT * FROM foods WHERE id = ? AND user_id = ?').get(id, userId)
db.prepare('INSERT INTO foods (user_id, name) VALUES (?, ?)').run(userId, name)
db.prepare('UPDATE foods SET name = ? WHERE id = ? AND user_id = ?').run(name, id, userId)
```

Soft delete pattern (foods, meals, activity_log, fasts): set `deleted_at = datetime('now')`. Filter `WHERE deleted_at IS NULL` on reads.

## Auth in v1 routes

`req.apiUser.id` always set (bearer auth always identifies a user). Always filter by `user_id = req.apiUser.id`. No single-user special case needed in v1.

## Wire format conventions

- IDs: integer
- Timestamps: ISO strings from `datetime('now')`
- JSON columns: stored as TEXT; parse with `try { JSON.parse(...) } catch { return {} }`
- 404: `{ error: 'Not found', code: 'not_found' }`
- 400: `{ error: '<reason>', code: '<snake_case>' }`
- List: `{ items: [...], total: N, limit: N, offset: N }`
- Create: 201 with created object
- Update: 200 with updated object
- Delete: 200 with `{ ok: true }`

## MCP server conventions (mcp-server/)

- `mcp-server/package.json`: `"type": "module"`, dep on `@modelcontextprotocol/sdk`
- Entry: `mcp-server/index.js` — stdio transport
- Tool naming: `<entity>_<op>` e.g. `food_create`, `food_list`, `food_get`, `food_update`, `food_delete`
- All tools call `/api/v1/<entity>` via `fetch` with `Authorization: Bearer ${process.env.NT_API_TOKEN}`
- `NT_API_URL` env var, defaults to `http://localhost:3001`

## Entity schema quick ref

| Entity   | Table        | Key columns                                           | Soft delete |
|----------|--------------|-------------------------------------------------------|-------------|
| foods    | foods        | id, user_id, name, brand, nutrition(JSON), portion, unit, category, barcode | deleted_at |
| meals    | meals        | id, user_id, name, nutrition(JSON), items(JSON), is_recipe, portion, unit, servings | deleted_at (add if not present) |
| diary    | diary        | id, user_id, date (UNIQUE with user_id), items(JSON), body_stats(JSON), water(JSON), notes | none — upsert by date |
| activity | activity_log | id, user_id, date, name, kcal, duration_min, distance, source | deleted_at |
| fasts    | fasts        | id, user_id, start_at, end_at (NULL=active), goal_hours, notes | deleted_at |
| workouts | workouts     | id, user_id, source, source_id, date, activity_name, calories, duration_ms | none |

## Test helper pattern

`mcp-server/test/helpers.js` exports `setup()` and `teardown()`:
- `setup()`: spawn server with `DB_PATH=/tmp/nt-test-$$.db`, register user, get PAT, return `{ baseUrl, token, cleanup }`.
- `teardown({ cleanup })`: kill server, delete DB.
