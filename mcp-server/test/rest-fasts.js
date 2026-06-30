/**
 * mcp-server/test/rest-fasts.js
 *
 * Integration tests for GET/POST/PUT/DELETE /api/v1/fasts
 * Uses node:test and node:assert. Requires a running server
 * bootstrapped via helpers.setup().
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, teardown } from './helpers.js';

const TEST_START = '2026-01-15T08:00:00Z';

let ctx;
let createdId;

async function apiFetch(ctx, method, path, body) {
  const opts = {
    method,
    headers: {
      Authorization: `Bearer ${ctx.token}`,
      'Content-Type': 'application/json',
    },
  };
  if (body !== undefined) opts.body = JSON.stringify(body);
  return fetch(`${ctx.baseUrl}${path}`, opts);
}

describe('REST /api/v1/fasts CRUD', () => {
  before(async () => {
    ctx = await setup();
  });

  after(async () => {
    await teardown(ctx);
  });

  it('POST /api/v1/fasts → 201 with start_at', async () => {
    const res = await apiFetch(ctx, 'POST', '/api/v1/fasts', {
      start_at: TEST_START,
      goal_hours: 18,
      notes: 'Test fast',
    });
    assert.equal(res.status, 201, `Expected 201, got ${res.status}`);
    const body = await res.json();
    assert.ok(body.id, 'Response should have an id');
    assert.equal(body.start_at, TEST_START);
    assert.equal(body.goal_hours, 18);
    assert.equal(body.notes, 'Test fast');
    assert.equal(body.end_at, null);
    assert.equal(body.active, true);
    createdId = body.id;
  });

  it('GET /api/v1/fasts/:id → 200 matches created fast', async () => {
    const res = await apiFetch(ctx, 'GET', `/api/v1/fasts/${createdId}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.id, createdId);
    assert.equal(body.start_at, TEST_START);
    assert.equal(body.goal_hours, 18);
    assert.equal(body.notes, 'Test fast');
    assert.equal(body.active, true);
  });

  it('GET /api/v1/fasts → 200 with total >= 1', async () => {
    const res = await apiFetch(ctx, 'GET', '/api/v1/fasts');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.items), 'items should be an array');
    assert.ok(typeof body.total === 'number', 'total should be a number');
    assert.ok(body.total >= 1, `total should be >= 1, got ${body.total}`);
    const found = body.items.find(e => e.id === createdId);
    assert.ok(found, 'Created fast should appear in list');
  });

  it('PUT /api/v1/fasts/:id → 200 with end_at set (fast ended)', async () => {
    const endAt = '2026-01-16T02:00:00Z';
    const res = await apiFetch(ctx, 'PUT', `/api/v1/fasts/${createdId}`, {
      end_at: endAt,
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.id, createdId);
    assert.equal(body.end_at, endAt);
    assert.equal(body.active, false);
    // Other fields preserved
    assert.equal(body.start_at, TEST_START);
    assert.equal(body.goal_hours, 18);
  });

  it('DELETE /api/v1/fasts/:id → 200 { ok: true }', async () => {
    const res = await apiFetch(ctx, 'DELETE', `/api/v1/fasts/${createdId}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { ok: true });
  });

  it('GET /api/v1/fasts/:id after delete → 404', async () => {
    const res = await apiFetch(ctx, 'GET', `/api/v1/fasts/${createdId}`);
    assert.equal(res.status, 404);
  });
});
