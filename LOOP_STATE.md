# LOOP_STATE

## Architecture (ADR)

### Component Map

```
Claude Desktop / Claude Code
        │
        ▼ MCP stdio transport
  MCP Server (mcp-server/)
  node mcp-server/index.js
        │  uses @modelcontextprotocol/sdk
        │  calls REST via fetch (loopback)
        ▼
  NutriTrace Server (:3001)
  /api/v1/* — Bearer-token auth
        │  bearerAuth + requireScope()
        │  scope-per-operation
        ▼
  better-sqlite3 (nutritrace.db)
```

### Locked Decisions

- **Stack**: Express 5 / better-sqlite3 / Svelte 5 / Capacitor. No TypeScript. No test framework pre-existing.
- **REST layer**: Extend `/api/v1/` (already has Bearer PAT auth, rate-limit, wire format). Do NOT add a second auth mechanism.
- **MCP server**: Separate `mcp-server/` package. Calls `/api/v1/` via loopback HTTP. Uses `@modelcontextprotocol/sdk`. Runs as stdio MCP server.
- **Auth**: MCP server reads `NT_API_TOKEN` env var, passes it as `Authorization: Bearer` to every v1 call.
- **Persistence**: All writes route through existing v1 REST handlers which in turn hit `server/db.js` directly (no separate service layer exists — routes ARE the service layer).
- **Scopes**: Extend `KNOWN_SCOPES` in `server/lib/api-tokens.js` for each new entity. No scope = no endpoint.
- **Migration**: No schema migration needed — all target tables already exist in `server/db.js`. State file says so explicitly.
- **Wire format**: Match existing v1 pattern from `routes/api/v1/foods.js` — `_toWire()` mapper, JSON body, stable field names.

## Entity Inventory

| Entity   | Table        | User-loggable | REST CRUD                 | MCP CRUD | Tested |
|----------|--------------|---------------|---------------------------|----------|--------|
| foods    | foods        | yes           | COMPLETE (GET+POST+PUT+DELETE) | —   | PASS   |
| meals    | meals        | yes           | COMPLETE                  | —        | PASS   |
| diary    | diary        | yes           | COMPLETE                  | —        | PASS   |
| activity | activity_log | yes           | COMPLETE                  | —        | PASS   |
| fasts    | fasts        | yes           | COMPLETE                  | —        | PASS   |
| workouts | workouts     | yes (read)    | partial (write POST only via LiftTrace) | —  | —  |

Excluded (not user-loggable via LLM): wellness_data (device-synced), user_settings (internal), api_tokens (admin), oidc/oauth (admin), ai_chat_history (session artifact).

## Done

- **Cycle 5** (VERIFIED PASS): `/api/v1/fasts` full CRUD + `read:fasts`/`write:fasts` scopes. 30/30 tests pass.
- **Cycle 4** (VERIFIED PASS): `/api/v1/activity` full CRUD + `read:activity`/`write:activity` scopes. 30/30 tests pass.
- **Cycle 3** (VERIFIED PASS): `/api/v1/diary` full CRUD + `read:diary`/`write:diary` scopes. 18/18 tests pass.
- **Cycle 2** (VERIFIED PASS): `/api/v1/meals` full CRUD + `read:meals`/`write:meals` scopes. 12/12 tests pass.
- **Cycle 1** (VERIFIED PASS): `POST/PUT/DELETE /api/v1/foods` + `write:foods` scope + test scaffold. 6/6 REST tests pass.

## In Progress

**Cycle 6** — `/api/v1/workouts` read CRUD.

## Next
2. **Cycle 2**: Add `/api/v1/meals` full CRUD. Scopes: `read:meals`, `write:meals`.
3. **Cycle 3**: Add `/api/v1/diary` full CRUD. Scopes: `read:diary`, `write:diary`. Diary is date-keyed; PUT upserts by date.
4. **Cycle 4**: Add `/api/v1/activity` full CRUD. Scopes: `read:activity`, `write:activity`.
5. **Cycle 5**: Add `/api/v1/fasts` full CRUD. Scopes: `read:fasts`, `write:fasts`.
6. **Cycle 6**: Add `/api/v1/workouts` read CRUD (GET list, GET :id). Scope: `read:workouts`.
7. **Cycle 7**: Build `mcp-server/` — scaffold + foods tools. Wire all tools for foods entity.
8. **Cycles 8-12**: MCP tools per remaining entity (meals, diary, activity, fasts, workouts).
9. **Cycle 13**: Full verifier pass — all entities, curl + MCP, migration up/down/up, secret scan.

## Verifier: Last Run

**Cycle 1 — PASS** (2026-06-30)
- 6/6 REST CRUD tests pass (`node mcp-server/test/run.js`)
- All curl assertions green: create 201, read 200, list total=1, update name changed, delete 200 `{ok:true}`, post-delete 404
- Secret scan: clean
- .env gitignored: yes (3 entries)

## Environment Notes

```bash
# Boot test instance (clean DB)
cd /Users/bunchc/Projects/nutritrace-llm-crud/server
DB_PATH=/tmp/nt-test.db JWT_SECRET=test-secret PORT=3002 node index.js

# Register + get session token (single-user mode — first user is auto-admin)
curl -s -X POST http://localhost:3002/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"username":"testuser","password":"TestPass1!"}' | jq .

# Create PAT via admin endpoint (requires session cookie from login)
# See mcp-server/test/helpers.js for scripted token creation

# Start MCP server
NT_API_URL=http://localhost:3002 NT_API_TOKEN=<nt_pat_...> \
  node /Users/bunchc/Projects/nutritrace-llm-crud/mcp-server/index.js

# Test suite (to be created in Cycle 1)
node mcp-server/test/run.js

# Lint: none configured (confirmed by CLAUDE.md)
# Type checks: none (JS-only project, confirmed by CLAUDE.md)
# Pre-existing test suite: NONE (confirmed by CLAUDE.md and file search)
#   Stop condition "existing suite passes" is vacuously satisfied.
```

## Blocked

_(nothing)_
