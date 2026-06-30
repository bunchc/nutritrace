/**
 * /api/v1/diary — full CRUD endpoint for diary entries.
 *
 * Diary is date-keyed: one row per (user_id, date). The UNIQUE constraint
 * means POST performs an upsert and PUT is a partial update.
 *
 * GET /          list entries with optional ?from / ?to date range
 * GET /:date     single entry by date (YYYY-MM-DD)
 * POST /         create/upsert by date
 * PUT /:date     partial update of existing entry
 * DELETE /:date  hard delete
 *
 * Scopes: read:diary (GET), write:diary (POST, PUT, DELETE).
 */
import { Router } from 'express';
import db from '../../../db.js';
import { wrap } from '../../../logger.js';
import { requireScope } from '../../../middleware/bearer-auth.js';

const router = Router();

const MAX_LIMIT = 90;
const DEFAULT_LIMIT = 30;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function _validDate(s) {
  return typeof s === 'string' && DATE_RE.test(s);
}

router.get('/', requireScope('read:diary'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(req.query.limit) || DEFAULT_LIMIT));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const from = req.query.from || null;
  const to = req.query.to || null;

  const conds = ['user_id = ?'];
  const args = [userId];

  if (from && _validDate(from)) {
    conds.push('date >= ?');
    args.push(from);
  }
  if (to && _validDate(to)) {
    conds.push('date <= ?');
    args.push(to);
  }

  const where = conds.join(' AND ');

  const totalRow = db.prepare(`SELECT COUNT(*) AS c FROM diary WHERE ${where}`).get(...args);
  const rows = db.prepare(
    `SELECT * FROM diary WHERE ${where} ORDER BY date DESC LIMIT ? OFFSET ?`
  ).all(...args, limit, offset);

  res.json({
    items: rows.map(_toWire),
    total: totalRow.c,
    limit,
    offset,
  });
}));

router.get('/:date', requireScope('read:diary'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const date = req.params.date;

  if (!_validDate(date)) {
    return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD', code: 'validation_error' });
  }

  const row = db.prepare(
    `SELECT * FROM diary WHERE date = ? AND user_id = ?`
  ).get(date, userId);

  if (!row) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  res.json(_toWire(row));
}));

router.post('/', requireScope('write:diary'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const { date, items, body_stats, water, notes } = req.body;

  if (!date || !_validDate(date)) {
    return res.status(400).json({ error: 'date is required and must be YYYY-MM-DD', code: 'validation_error' });
  }

  const itemsJson = JSON.stringify(Array.isArray(items) ? items : []);
  const bodyStatsJson = JSON.stringify(body_stats && typeof body_stats === 'object' ? body_stats : {});
  const waterJson = JSON.stringify(Array.isArray(water) ? water : []);
  const notesVal = notes !== undefined ? (notes || null) : null;

  db.prepare(
    `INSERT INTO diary (user_id, date, items, body_stats, water, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(date, user_id) DO UPDATE SET
       items      = excluded.items,
       body_stats = excluded.body_stats,
       water      = excluded.water,
       notes      = excluded.notes,
       updated_at = datetime('now')`
  ).run(userId, date, itemsJson, bodyStatsJson, waterJson, notesVal);

  const created = db.prepare(`SELECT * FROM diary WHERE date = ? AND user_id = ?`).get(date, userId);
  return res.status(201).json(_toWire(created));
}));

router.put('/:date', requireScope('write:diary'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const date = req.params.date;

  if (!_validDate(date)) {
    return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD', code: 'validation_error' });
  }

  const existing = db.prepare(
    `SELECT * FROM diary WHERE date = ? AND user_id = ?`
  ).get(date, userId);

  if (!existing) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  const { items, body_stats, water, notes } = req.body;

  const updatedItems = items !== undefined
    ? JSON.stringify(Array.isArray(items) ? items : [])
    : existing.items;
  const updatedBodyStats = body_stats !== undefined
    ? JSON.stringify(body_stats && typeof body_stats === 'object' ? body_stats : {})
    : existing.body_stats;
  const updatedWater = water !== undefined
    ? JSON.stringify(Array.isArray(water) ? water : [])
    : existing.water;
  const updatedNotes = notes !== undefined ? (notes || null) : existing.notes;

  db.prepare(
    `UPDATE diary SET items=?, body_stats=?, water=?, notes=?, updated_at=datetime('now')
     WHERE date = ? AND user_id = ?`
  ).run(updatedItems, updatedBodyStats, updatedWater, updatedNotes, date, userId);

  const updated = db.prepare(`SELECT * FROM diary WHERE date = ? AND user_id = ?`).get(date, userId);
  return res.json(_toWire(updated));
}));

router.delete('/:date', requireScope('write:diary'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const date = req.params.date;

  if (!_validDate(date)) {
    return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD', code: 'validation_error' });
  }

  const r = db.prepare(
    `DELETE FROM diary WHERE date = ? AND user_id = ?`
  ).run(date, userId);

  if (r.changes === 0) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  return res.json({ ok: true });
}));

function _toWire(row) {
  let items = [];
  try { items = JSON.parse(row.items || '[]'); } catch { items = []; }

  let body_stats = {};
  try { body_stats = JSON.parse(row.body_stats || '{}'); } catch { body_stats = {}; }

  let water = [];
  try { water = JSON.parse(row.water || '[]'); } catch { water = []; }

  return {
    id:         row.id,
    date:       row.date,
    items,
    body_stats,
    water,
    notes:      row.notes || null,
    updated_at: row.updated_at,
  };
}

export default router;
