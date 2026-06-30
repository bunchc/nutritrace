/**
 * mcp-server/test/rest-activity.js
 *
 * Integration tests for GET/POST/PUT/DELETE /api/v1/activity
 * Uses node:test and node:assert. Requires a running server
 * bootstrapped via helpers.setup().
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, teardown } from './helpers.js';

const TEST_DATE = '2026-03-10';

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

describe('REST /api/v1/activity CRUD', () => {
  before(async () => {
    ctx = await setup();
  });

  after(async () => {
    await teardown(ctx);
  });

  it('POST /api/v1/activity → 201 with required fields', async () => {
    const res = await apiFetch(ctx, 'POST', '/api/v1/activity', {
      date: TEST_DATE,
      name: 'Morning Run',
      kcal: 350,
      duration_min: 30,
      distance: '5km',
    });
    assert.equal(res.status, 201, `Expected 201, got ${res.status}`);
    const body = await res.json();
    assert.ok(body.id, 'Response should have an id');
    assert.equal(body.date, TEST_DATE);
    assert.equal(body.name, 'Morning Run');
    assert.equal(body.kcal, 350);
    assert.equal(body.duration_min, 30);
    assert.equal(body.distance, '5km');
    assert.equal(body.source, 'llm');
    createdId = body.id;
  });

  it('GET /api/v1/activity/:id → 200 matches created entry', async () => {
    const res = await apiFetch(ctx, 'GET', `/api/v1/activity/${createdId}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.id, createdId);
    assert.equal(body.date, TEST_DATE);
    assert.equal(body.name, 'Morning Run');
    assert.equal(body.kcal, 350);
    assert.equal(body.source, 'llm');
  });

  it('GET /api/v1/activity → 200 with total >= 1', async () => {
    const res = await apiFetch(ctx, 'GET', '/api/v1/activity');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.items), 'items should be an array');
    assert.ok(typeof body.total === 'number', 'total should be a number');
    assert.ok(body.total >= 1, `total should be >= 1, got ${body.total}`);
    const found = body.items.find(e => e.id === createdId);
    assert.ok(found, 'Created entry should appear in list');
  });

  it('PUT /api/v1/activity/:id → 200 with name and kcal changed', async () => {
    const res = await apiFetch(ctx, 'PUT', `/api/v1/activity/${createdId}`, {
      name: 'Evening Jog',
      kcal: 400,
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.id, createdId);
    assert.equal(body.name, 'Evening Jog');
    assert.equal(body.kcal, 400);
    // Other fields preserved
    assert.equal(body.date, TEST_DATE);
    assert.equal(body.duration_min, 30);
    assert.equal(body.distance, '5km');
  });

  it('DELETE /api/v1/activity/:id → 200 { ok: true }', async () => {
    const res = await apiFetch(ctx, 'DELETE', `/api/v1/activity/${createdId}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { ok: true });
  });

  it('GET /api/v1/activity/:id after delete → 404', async () => {
    const res = await apiFetch(ctx, 'GET', `/api/v1/activity/${createdId}`);
    assert.equal(res.status, 404);
  });
});
