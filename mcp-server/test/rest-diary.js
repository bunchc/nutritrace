/**
 * mcp-server/test/rest-diary.js
 *
 * Integration tests for GET/POST/PUT/DELETE /api/v1/diary
 * Uses node:test and node:assert. Requires a running server
 * bootstrapped via helpers.setup().
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, teardown } from './helpers.js';

const TEST_DATE = '2026-01-15';

let ctx;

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

describe('REST /api/v1/diary CRUD', () => {
  before(async () => {
    ctx = await setup();
  });

  after(async () => {
    await teardown(ctx);
  });

  it('POST /api/v1/diary → 201 with date', async () => {
    const res = await apiFetch(ctx, 'POST', '/api/v1/diary', {
      date: TEST_DATE,
      items: [{ food_id: 1, amount: 150, unit: 'g' }],
      body_stats: { weight: 70.5 },
      water: [{ amount: 250, time: '08:00' }],
      notes: 'Test diary entry',
    });
    assert.equal(res.status, 201, `Expected 201, got ${res.status}`);
    const body = await res.json();
    assert.ok(body.id, 'Response should have an id');
    assert.equal(body.date, TEST_DATE);
    assert.deepEqual(body.body_stats, { weight: 70.5 });
    assert.equal(body.notes, 'Test diary entry');
    assert.ok(Array.isArray(body.items), 'items should be an array');
    assert.ok(Array.isArray(body.water), 'water should be an array');
  });

  it('GET /api/v1/diary/2026-01-15 → 200 matches created entry', async () => {
    const res = await apiFetch(ctx, 'GET', `/api/v1/diary/${TEST_DATE}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.date, TEST_DATE);
    assert.equal(body.notes, 'Test diary entry');
    assert.deepEqual(body.body_stats, { weight: 70.5 });
  });

  it('GET /api/v1/diary → 200 with total >= 1', async () => {
    const res = await apiFetch(ctx, 'GET', '/api/v1/diary');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.items), 'items should be an array');
    assert.ok(typeof body.total === 'number', 'total should be a number');
    assert.ok(body.total >= 1, `total should be >= 1, got ${body.total}`);
    const found = body.items.find(e => e.date === TEST_DATE);
    assert.ok(found, 'Created entry should appear in list');
  });

  it('PUT /api/v1/diary/2026-01-15 → 200 with notes changed', async () => {
    const res = await apiFetch(ctx, 'PUT', `/api/v1/diary/${TEST_DATE}`, {
      notes: 'Updated diary notes',
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.date, TEST_DATE);
    assert.equal(body.notes, 'Updated diary notes');
    // Other fields preserved
    assert.deepEqual(body.body_stats, { weight: 70.5 });
  });

  it('DELETE /api/v1/diary/2026-01-15 → 200 { ok: true }', async () => {
    const res = await apiFetch(ctx, 'DELETE', `/api/v1/diary/${TEST_DATE}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { ok: true });
  });

  it('GET /api/v1/diary/2026-01-15 after delete → 404', async () => {
    const res = await apiFetch(ctx, 'GET', `/api/v1/diary/${TEST_DATE}`);
    assert.equal(res.status, 404);
  });
});
