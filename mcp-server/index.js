#!/usr/bin/env node
/**
 * NutriTrace MCP server — wraps the /api/v1 REST endpoints as MCP tools.
 *
 * Usage: NUTRITRACE_URL=http://192.168.1.250:3000 NUTRITRACE_TOKEN=<token> node index.js
 *
 * All tools require a bearer token with the appropriate scope (create one in
 * NutriTrace → Settings → API Tokens).
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const BASE = (process.env.NUTRITRACE_URL || 'http://localhost:3000').replace(/\/$/, '');
const TOKEN = process.env.NUTRITRACE_TOKEN;

if (!TOKEN) {
  console.error('NUTRITRACE_TOKEN is required');
  process.exit(1);
}

async function api(method, path, body) {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const server = new McpServer({ name: 'nutritrace', version: '0.1.0' });

// ── Foods ────────────────────────────────────────────────────────────────────

server.tool('list_foods', 'Search custom foods', {
  query: z.string().optional().describe('Search term'),
  limit: z.number().int().min(1).max(100).default(20).optional(),
  offset: z.number().int().min(0).default(0).optional(),
}, async ({ query, limit, offset }) => {
  const qs = new URLSearchParams();
  if (query) qs.set('q', query);
  if (limit != null) qs.set('limit', limit);
  if (offset != null) qs.set('offset', offset);
  const data = await api('GET', `/foods?${qs}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('get_food', 'Get a food by ID', {
  id: z.number().int().describe('Food ID'),
}, async ({ id }) => {
  const data = await api('GET', `/foods/${id}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

function _foodBody({ calories, protein, carbs, fat, serving_size, serving_unit, ...rest }) {
  const nutrition = {};
  if (calories != null) nutrition.calories      = calories;
  if (protein  != null) nutrition.proteins      = protein;   // UI reads 'proteins'
  if (carbs    != null) nutrition.carbohydrates = carbs;     // UI reads 'carbohydrates'
  if (fat      != null) nutrition.fat           = fat;
  const body = { ...rest };
  if (Object.keys(nutrition).length) body.nutrition = nutrition;
  if (serving_size != null) body.portion = serving_size;
  if (serving_unit != null) body.unit    = serving_unit;
  return body;
}

server.tool('create_food', 'Create a custom food', {
  name: z.string(),
  calories: z.number().optional(),
  protein: z.number().optional(),
  carbs: z.number().optional(),
  fat: z.number().optional(),
  serving_size: z.number().optional(),
  serving_unit: z.string().optional(),
}, async (body) => {
  const data = await api('POST', '/foods', _foodBody(body));
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('update_food', 'Update a custom food', {
  id: z.number().int(),
  name: z.string().optional(),
  calories: z.number().optional(),
  protein: z.number().optional(),
  carbs: z.number().optional(),
  fat: z.number().optional(),
  serving_size: z.number().optional(),
  serving_unit: z.string().optional(),
}, async ({ id, ...body }) => {
  const data = await api('PUT', `/foods/${id}`, _foodBody(body));
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('delete_food', 'Delete a custom food', {
  id: z.number().int(),
}, async ({ id }) => {
  await api('DELETE', `/foods/${id}`);
  return { content: [{ type: 'text', text: `Food ${id} deleted` }] };
});

// ── Meals ────────────────────────────────────────────────────────────────────

server.tool('list_meals', 'List saved meals', {
  limit: z.number().int().min(1).max(100).default(20).optional(),
  offset: z.number().int().min(0).default(0).optional(),
}, async ({ limit, offset }) => {
  const qs = new URLSearchParams({ limit, offset });
  const data = await api('GET', `/meals?${qs}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('get_meal', 'Get a meal by ID', {
  id: z.number().int(),
}, async ({ id }) => {
  const data = await api('GET', `/meals/${id}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('create_meal', 'Create a saved meal', {
  name: z.string(),
  items: z.array(z.object({
    food_id: z.number().int(),
    amount: z.number(),
    unit: z.string().optional(),
  })).optional(),
}, async (body) => {
  const data = await api('POST', '/meals', body);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('update_meal', 'Update a saved meal', {
  id: z.number().int(),
  name: z.string().optional(),
  items: z.array(z.object({
    food_id: z.number().int(),
    amount: z.number(),
    unit: z.string().optional(),
  })).optional(),
}, async ({ id, ...body }) => {
  const data = await api('PUT', `/meals/${id}`, body);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('delete_meal', 'Delete a saved meal', {
  id: z.number().int(),
}, async ({ id }) => {
  await api('DELETE', `/meals/${id}`);
  return { content: [{ type: 'text', text: `Meal ${id} deleted` }] };
});

// ── Diary ────────────────────────────────────────────────────────────────────

server.tool('list_diary', 'List diary entries', {
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Start date YYYY-MM-DD'),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('End date YYYY-MM-DD'),
  limit: z.number().int().min(1).max(90).default(30).optional(),
}, async ({ from, to, limit }) => {
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  if (limit != null) qs.set('limit', limit);
  const data = await api('GET', `/diary?${qs}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('get_diary_entry', 'Get diary entry for a date', {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('YYYY-MM-DD'),
}, async ({ date }) => {
  const data = await api('GET', `/diary/${date}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

const _diaryItemSchema = z.object({
  food_id:  z.number().int().optional(),
  name:     z.string().optional(),
  amount:   z.number(),
  unit:     z.string().optional(),
  meal:     z.number().int().min(0).max(10).optional().describe('Meal slot: 0=Breakfast 1=Lunch 2=Dinner 3=Snacks'),
  calories: z.number().optional(),
  protein:  z.number().optional(),
  carbs:    z.number().optional(),
  fat:      z.number().optional(),
});

server.tool('upsert_diary_entry', 'Create or replace a diary entry for a date (preserves existing body_stats, water, notes)', {
  date:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z.array(_diaryItemSchema).optional(),
}, async ({ date, items }) => {
  // GET existing entry so we can preserve body_stats, water, notes
  let existing = null;
  try {
    existing = await api('GET', `/diary/${date}`);
  } catch (e) {
    if (!e.message.startsWith('404')) throw e;
  }

  const payload = { date, items: items ?? [] };
  if (existing) {
    if (existing.body_stats && Object.keys(existing.body_stats).length > 0)
      payload.body_stats = existing.body_stats;
    if (existing.water && existing.water.length > 0) payload.water = existing.water;
    if (existing.notes) payload.notes = existing.notes;
    const data = await api('PUT', `/diary/${date}`, payload);
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  } else {
    const data = await api('POST', '/diary', payload);
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  }
});

// Build a proper diary item snapshot from a sparse {food_id, amount, meal, ...} spec.
// The app stores full food-row copies in diary items (not just food_id references),
// so we fetch the food and merge; items without food_id are stored as-is.
async function _expandDiaryItem({ food_id, amount, meal, unit, calories, protein, carbs, fat, name }) {
  if (!food_id) {
    const nutrition = {};
    if (calories != null) nutrition.calories = calories;
    if (protein  != null) nutrition.protein  = protein;
    if (carbs    != null) nutrition.carbs    = carbs;
    if (fat      != null) nutrition.fat      = fat;
    return { name, nutrition, quantity: amount ?? 1, unit, meal: meal ?? 0, addedAt: new Date().toISOString() };
  }
  const food = await api('GET', `/foods/${food_id}`);
  return {
    ...food,
    id: food.id,
    food_server_id: food.id,
    quantity: amount ?? 1,
    unit: unit ?? food.unit,
    meal: meal ?? 0,
    addedAt: new Date().toISOString(),
  };
}

server.tool('update_diary_entry', 'Append items to an existing diary entry (preserves existing items)', {
  date:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z.array(_diaryItemSchema).optional(),
}, async ({ date, ...body }) => {
  if (body.items && body.items.length > 0) {
    // ponytail: append semantics — fetch existing so we don't clobber other meals
    const existing = await api('GET', `/diary/${date}`);
    const expanded = await Promise.all(body.items.map(_expandDiaryItem));
    body.items = [...(existing?.items || []), ...expanded];
  }
  const data = await api('PUT', `/diary/${date}`, body);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('delete_diary_meal', 'Remove all items from a specific meal slot in a diary entry', {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  meal: z.number().int().min(0).max(10).describe('Meal slot to clear: 0=Breakfast 1=Lunch 2=Dinner 3=Snacks'),
}, async ({ date, meal }) => {
  const existing = await api('GET', `/diary/${date}`);
  const filtered = (existing?.items || []).filter(i => i.meal !== meal);
  const data = await api('PUT', `/diary/${date}`, { items: filtered });
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('delete_diary_entry', 'Delete a diary entry', {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
}, async ({ date }) => {
  await api('DELETE', `/diary/${date}`);
  return { content: [{ type: 'text', text: `Diary entry for ${date} deleted` }] };
});

// ── Body Stats ───────────────────────────────────────────────────────────────

const _bodyStatFields = {
  weight:       z.number().optional().describe('Body weight'),
  weight_unit:  z.enum(['kg', 'lb']).optional(),
  body_fat:     z.number().optional().describe('Body fat percentage'),
  body_water:   z.number().optional().describe('Body water percentage'),
  neck:         z.number().optional(),
  waist:        z.number().optional(),
  hips:         z.number().optional(),
  chest:        z.number().optional(),
  thighs:       z.number().optional(),
  biceps:       z.number().optional(),
  calves:       z.number().optional(),
  lengths_unit: z.enum(['in', 'cm']).optional(),
};

server.tool('list_body_stats', 'List diary dates that have body stats recorded', {
  from:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.number().int().min(1).max(90).default(30).optional(),
}, async ({ from, to, limit }) => {
  const qs = new URLSearchParams();
  if (from)  qs.set('from', from);
  if (to)    qs.set('to', to);
  if (limit != null) qs.set('limit', limit);
  const data = await api('GET', `/diary?${qs}`);
  // Filter to entries that have non-empty body_stats
  const withStats = (data.items || [])
    .filter(e => e.body_stats && Object.keys(e.body_stats).length > 0)
    .map(e => ({ date: e.date, body_stats: e.body_stats }));
  return { content: [{ type: 'text', text: JSON.stringify(withStats, null, 2) }] };
});

server.tool('get_body_stats', 'Get body stats for a specific date', {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('YYYY-MM-DD'),
}, async ({ date }) => {
  const data = await api('GET', `/diary/${date}`);
  return { content: [{ type: 'text', text: JSON.stringify(data.body_stats || {}, null, 2) }] };
});

server.tool('upsert_body_stats', 'Set (merge) body stats for a date. Stores into the diary entry body_stats field using the keys the UI reads: weight+weight_unit, body_fat, body_water, and body measurements.', {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('YYYY-MM-DD'),
  ..._bodyStatFields,
}, async ({ date, ...fields }) => {
  // Drop nullish values so we only merge actual inputs
  const incoming = Object.fromEntries(Object.entries(fields).filter(([, v]) => v != null));

  // GET existing diary entry to merge body_stats and handle missing-entry case
  let existing = null;
  try {
    existing = await api('GET', `/diary/${date}`);
  } catch (e) {
    if (!e.message.startsWith('404')) throw e;
  }

  let data;
  if (existing) {
    // Merge: existing fields first, new values win
    const merged = { ...(existing.body_stats || {}), ...incoming };
    data = await api('PUT', `/diary/${date}`, { body_stats: merged });
  } else {
    // No diary entry yet — create one (items/water default to [])
    data = await api('POST', '/diary', { date, body_stats: incoming });
  }
  return { content: [{ type: 'text', text: JSON.stringify(data.body_stats, null, 2) }] };
});

server.tool('delete_body_stats', 'Clear all body stats for a date', {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('YYYY-MM-DD'),
}, async ({ date }) => {
  await api('PUT', `/diary/${date}`, { body_stats: {} });
  return { content: [{ type: 'text', text: `Body stats cleared for ${date}` }] };
});

// ── Activity ─────────────────────────────────────────────────────────────────

server.tool('list_activity', 'List activity log entries', {
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.number().int().min(1).max(100).default(30).optional(),
}, async ({ from, to, limit }) => {
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  if (limit != null) qs.set('limit', limit);
  const data = await api('GET', `/activity?${qs}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('get_activity', 'Get an activity entry by ID', {
  id: z.number().int(),
}, async ({ id }) => {
  const data = await api('GET', `/activity/${id}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('create_activity', 'Log an activity', {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  name: z.string(),
  calories_burned: z.number().optional(),
  duration_minutes: z.number().optional(),
}, async ({ calories_burned, duration_minutes, ...rest }) => {
  const body = { ...rest };
  if (calories_burned != null) body.kcal = calories_burned;
  if (duration_minutes != null) body.duration_min = duration_minutes;
  const data = await api('POST', '/activity', body);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('update_activity', 'Update an activity entry', {
  id: z.number().int(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  name: z.string().optional(),
  calories_burned: z.number().optional(),
  duration_minutes: z.number().optional(),
}, async ({ id, calories_burned, duration_minutes, ...rest }) => {
  const body = { ...rest };
  if (calories_burned != null) body.kcal = calories_burned;
  if (duration_minutes != null) body.duration_min = duration_minutes;
  const data = await api('PUT', `/activity/${id}`, body);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('delete_activity', 'Delete an activity entry', {
  id: z.number().int(),
}, async ({ id }) => {
  await api('DELETE', `/activity/${id}`);
  return { content: [{ type: 'text', text: `Activity ${id} deleted` }] };
});

// ── Fasts ────────────────────────────────────────────────────────────────────

server.tool('list_fasts', 'List fasting records', {
  limit: z.number().int().min(1).max(100).default(20).optional(),
  offset: z.number().int().min(0).default(0).optional(),
}, async ({ limit, offset }) => {
  const qs = new URLSearchParams({ limit, offset });
  const data = await api('GET', `/fasts?${qs}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('get_fast', 'Get a fasting record by ID', {
  id: z.number().int(),
}, async ({ id }) => {
  const data = await api('GET', `/fasts/${id}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('create_fast', 'Create a fasting record', {
  started_at: z.string().describe('ISO 8601 datetime'),
  ended_at: z.string().optional().describe('ISO 8601 datetime'),
  notes: z.string().optional(),
}, async (body) => {
  const data = await api('POST', '/fasts', body);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('update_fast', 'Update a fasting record', {
  id: z.number().int(),
  started_at: z.string().optional(),
  ended_at: z.string().optional(),
  notes: z.string().optional(),
}, async ({ id, ...body }) => {
  const data = await api('PUT', `/fasts/${id}`, body);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('delete_fast', 'Delete a fasting record', {
  id: z.number().int(),
}, async ({ id }) => {
  await api('DELETE', `/fasts/${id}`);
  return { content: [{ type: 'text', text: `Fast ${id} deleted` }] };
});

// ── Body Composition ─────────────────────────────────────────────────────────

server.tool('log_body_composition', 'Log a body composition snapshot for a date', {
  date:         z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('YYYY-MM-DD'),
  weight_lbs:   z.number().optional().describe('Body weight in pounds'),
  bmi:          z.number().optional().describe('Body Mass Index'),
  body_fat_pct: z.number().min(0).max(100).optional().describe('Body fat percentage (0-100)'),
  muscle_pct:   z.number().min(0).max(100).optional().describe('Muscle percentage (0-100)'),
  water_pct:    z.number().min(0).max(100).optional().describe('Body water percentage (0-100)'),
  notes:        z.string().optional(),
}, async ({ date, ...fields }) => {
  const data = await api('PUT', `/body-composition/${date}`, fields);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});

server.tool('list_body_composition', 'List body composition entries', {
  from:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Start date YYYY-MM-DD'),
  to:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('End date YYYY-MM-DD'),
  limit: z.number().int().min(1).max(90).default(30).optional(),
}, async ({ from, to, limit }) => {
  const qs = new URLSearchParams();
  if (from)        qs.set('from',  from);
  if (to)          qs.set('to',    to);
  if (limit != null) qs.set('limit', limit);
  const data = await api('GET', `/body-composition?${qs}`);
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
});


// ─────────────────────────────────────────────────────────────────────────────

const transport = new StdioServerTransport();
await server.connect(transport);
