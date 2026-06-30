/**
 * /api/v1/meals — full CRUD endpoint for meals/recipes.
 *
 * GET /          list meals for the authenticated user
 * GET /:id       single meal by id
 * POST /         create a meal
 * PUT /:id       partial update
 * DELETE /:id    hard delete
 *
 * Scopes: read:meals (GET), write:meals (POST, PUT, DELETE).
 */
import { Router } from 'express';
import db from '../../../db.js';
import { wrap } from '../../../logger.js';
import { requireScope } from '../../../middleware/bearer-auth.js';

const router = Router();

const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 100;

router.get('/', requireScope('read:meals'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(req.query.limit) || DEFAULT_LIMIT));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const totalRow = db.prepare(
    `SELECT COUNT(*) AS c FROM meals WHERE user_id = ?`
  ).get(userId);
  const rows = db.prepare(
    `SELECT * FROM meals WHERE user_id = ? ORDER BY name ASC LIMIT ? OFFSET ?`
  ).all(userId, limit, offset);

  res.json({
    items: rows.map(_toWire),
    total: totalRow.c,
    limit,
    offset,
  });
}));

router.get('/:id', requireScope('read:meals'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }
  const row = db.prepare(
    `SELECT * FROM meals WHERE id = ? AND user_id = ?`
  ).get(id, userId);
  if (!row) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }
  res.json(_toWire(row));
}));

router.post('/', requireScope('write:meals'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const { name, nutrition, items, img_url, notes, is_recipe, portion, unit, servings } = req.body;

  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'name is required', code: 'validation_error' });
  }

  const nutritionJson = JSON.stringify(
    nutrition && typeof nutrition === 'object' ? nutrition : {}
  );
  const itemsJson = JSON.stringify(
    Array.isArray(items) ? items : []
  );

  const r = db.prepare(
    `INSERT INTO meals (user_id, name, nutrition, items, img_url, notes, is_recipe, portion, unit, servings, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  ).run(
    userId,
    name.trim(),
    nutritionJson,
    itemsJson,
    img_url || null,
    notes || null,
    is_recipe ? 1 : 0,
    typeof portion === 'number' ? portion : 100,
    unit || 'g',
    typeof servings === 'number' ? servings : 1,
  );

  const created = db.prepare(`SELECT * FROM meals WHERE id = ?`).get(r.lastInsertRowid);
  return res.status(201).json(_toWire(created));
}));

router.put('/:id', requireScope('write:meals'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  const existing = db.prepare(
    `SELECT * FROM meals WHERE id = ? AND user_id = ?`
  ).get(id, userId);
  if (!existing) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  const { name, nutrition, items, img_url, notes, is_recipe, portion, unit, servings } = req.body;

  const updatedName = name !== undefined ? String(name).trim() : existing.name;
  const updatedNutrition = nutrition !== undefined
    ? JSON.stringify(typeof nutrition === 'object' && nutrition !== null ? nutrition : {})
    : existing.nutrition;
  const updatedItems = items !== undefined
    ? JSON.stringify(Array.isArray(items) ? items : [])
    : existing.items;
  const updatedImgUrl = img_url !== undefined ? (img_url || null) : existing.img_url;
  const updatedNotes = notes !== undefined ? (notes || null) : existing.notes;
  const updatedIsRecipe = is_recipe !== undefined ? (is_recipe ? 1 : 0) : existing.is_recipe;
  const updatedPortion = portion !== undefined ? portion : existing.portion;
  const updatedUnit = unit !== undefined ? (unit || 'g') : existing.unit;
  const updatedServings = servings !== undefined ? servings : existing.servings;

  db.prepare(
    `UPDATE meals SET name=?, nutrition=?, items=?, img_url=?, notes=?, is_recipe=?, portion=?, unit=?, servings=?
     WHERE id = ? AND user_id = ?`
  ).run(updatedName, updatedNutrition, updatedItems, updatedImgUrl, updatedNotes,
        updatedIsRecipe, updatedPortion, updatedUnit, updatedServings, id, userId);

  const updated = db.prepare(`SELECT * FROM meals WHERE id = ?`).get(id);
  return res.json(_toWire(updated));
}));

router.delete('/:id', requireScope('write:meals'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  const r = db.prepare(
    `DELETE FROM meals WHERE id = ? AND user_id = ?`
  ).run(id, userId);

  if (r.changes === 0) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  return res.json({ ok: true });
}));

function _toWire(row) {
  let nutrition = {};
  try { nutrition = JSON.parse(row.nutrition || '{}'); } catch { nutrition = {}; }

  let items = [];
  try { items = JSON.parse(row.items || '[]'); } catch { items = []; }

  return {
    id:        row.id,
    name:      row.name,
    nutrition,
    items,
    img_url:   row.img_url || null,
    notes:     row.notes || null,
    is_recipe: row.is_recipe === 1,
    portion:   row.portion ?? 100,
    unit:      row.unit || 'g',
    servings:  row.servings ?? 1,
    created_at: row.created_at,
  };
}

export default router;
