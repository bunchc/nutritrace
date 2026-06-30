/**
 * mcp-server/test/rest-foods.js
 *
 * Integration tests for GET/POST/PUT/DELETE /api/v1/foods
 * Uses node:test and node:assert. Requires a running server
 * bootstrapped via helpers.setup().
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, teardown } from './helpers.js';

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

describe('REST /api/v1/foods CRUD', () => {
  before(async () => {
    ctx = await setup();
  });

  after(async () => {
    await teardown(ctx);
  });

  it('POST /api/v1/foods → 201 with id', async () => {
    const res = await apiFetch(ctx, 'POST', '/api/v1/foods', {
      name: 'Test Apple',
      nutrition: { calories: 52, protein: 0.3 },
      unit: 'g',
      portion: 100,
    });
    assert.equal(res.status, 201, `Expected 201, got ${res.status}`);
    const body = await res.json();
    assert.ok(body.id, 'Response should have an id');
    assert.equal(body.name, 'Test Apple');
    assert.equal(body.unit, 'g');
    assert.equal(body.portion, 100);
    assert.deepEqual(body.nutrition, { calories: 52, protein: 0.3 });
    createdId = body.id;
  });

  it('GET /api/v1/foods/:id → 200 matches created food', async () => {
    assert.ok(createdId, 'createdId must be set from previous test');
    const res = await apiFetch(ctx, 'GET', `/api/v1/foods/${createdId}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.id, createdId);
    assert.equal(body.name, 'Test Apple');
  });

  it('GET /api/v1/foods → 200 includes created item', async () => {
    const res = await apiFetch(ctx, 'GET', '/api/v1/foods');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.items), 'items should be an array');
    const found = body.items.find(f => f.id === createdId);
    assert.ok(found, 'Created food should appear in list');
  });

  it('PUT /api/v1/foods/:id → 200 with updated name', async () => {
    assert.ok(createdId, 'createdId must be set from previous test');
    const res = await apiFetch(ctx, 'PUT', `/api/v1/foods/${createdId}`, {
      name: 'Updated Apple',
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.id, createdId);
    assert.equal(body.name, 'Updated Apple');
    // Other fields preserved
    assert.equal(body.unit, 'g');
  });

  it('DELETE /api/v1/foods/:id → 200 with { ok: true }', async () => {
    assert.ok(createdId, 'createdId must be set from previous test');
    const res = await apiFetch(ctx, 'DELETE', `/api/v1/foods/${createdId}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { ok: true });
  });

  it('GET /api/v1/foods/:id after delete → 404', async () => {
    assert.ok(createdId, 'createdId must be set from previous test');
    const res = await apiFetch(ctx, 'GET', `/api/v1/foods/${createdId}`);
    assert.equal(res.status, 404);
  });
});
