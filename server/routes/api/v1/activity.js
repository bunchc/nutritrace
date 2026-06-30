/**
 * /api/v1/activity — CRUD for activity_log entries.
 *
 * GET /          list (scope: read:activity). Supports ?date=YYYY-MM-DD filter.
 * GET /:id       read one (scope: read:activity).
 * POST /         create (scope: write:activity). source set to 'llm'.
 * PUT /:id       partial update (scope: write:activity).
 * DELETE /:id    soft delete (scope: write:activity).
 */
import { Router } from 'express';
import db from '../../../db.js';
import { wrap } from '../../../logger.js';
import { requireScope } from '../../../middleware/bearer-auth.js';

const router = Router();

const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 100;

router.get('/', requireScope('read:activity'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const date = String(req.query.date || '').trim();
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(req.query.limit) || DEFAULT_LIMIT));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const conds = ['user_id = ?', 'deleted_at IS NULL'];
  const args = [userId];

  if (date) {
    conds.push('date = ?');
    args.push(date);
  }

  const where = conds.join(' AND ');

  const totalRow = db.prepare(`SELECT COUNT(*) AS c FROM activity_log WHERE ${where}`).get(...args);
  const rows = db.prepare(
    `SELECT * FROM activity_log WHERE ${where} ORDER BY date DESC, id DESC LIMIT ? OFFSET ?`
  ).all(...args, limit, offset);

  res.json({
    items: rows.map(_toWire),
    total: totalRow.c,
    limit,
    offset,
  });
}));

router.get('/:id', requireScope('read:activity'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }
  const row = db.prepare(
    `SELECT * FROM activity_log WHERE id = ? AND user_id = ? AND deleted_at IS NULL`
  ).get(id, userId);
  if (!row) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }
  res.json(_toWire(row));
}));

router.post('/', requireScope('write:activity'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const { date, name, kcal, duration_min, distance } = req.body;

  if (!date || typeof date !== 'string' || !date.trim()) {
    return res.status(400).json({ error: 'date is required', code: 'validation_error' });
  }
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'name is required', code: 'validation_error' });
  }
  if (kcal === undefined || kcal === null || !Number.isFinite(Number(kcal))) {
    return res.status(400).json({ error: 'kcal is required', code: 'validation_error' });
  }

  const r = db.prepare(
    `INSERT INTO activity_log (user_id, date, name, kcal, duration_min, distance, source)
     VALUES (?, ?, ?, ?, ?, ?, 'llm')`
  ).run(
    userId,
    date.trim(),
    name.trim(),
    Number(kcal),
    duration_min !== undefined ? (Number.isFinite(Number(duration_min)) ? Number(duration_min) : null) : null,
    distance !== undefined ? (distance || null) : null,
  );

  const created = db.prepare(`SELECT * FROM activity_log WHERE id = ?`).get(r.lastInsertRowid);
  return res.status(201).json(_toWire(created));
}));

router.put('/:id', requireScope('write:activity'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  const existing = db.prepare(
    `SELECT * FROM activity_log WHERE id = ? AND user_id = ? AND deleted_at IS NULL`
  ).get(id, userId);
  if (!existing) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  const { date, name, kcal, duration_min, distance } = req.body;

  const updatedDate = date !== undefined ? String(date).trim() : existing.date;
  const updatedName = name !== undefined ? String(name).trim() : existing.name;
  const updatedKcal = kcal !== undefined ? Number(kcal) : existing.kcal;
  const updatedDurationMin = duration_min !== undefined
    ? (duration_min !== null && Number.isFinite(Number(duration_min)) ? Number(duration_min) : null)
    : existing.duration_min;
  const updatedDistance = distance !== undefined ? (distance || null) : existing.distance;

  db.prepare(
    `UPDATE activity_log SET date=?, name=?, kcal=?, duration_min=?, distance=?, updated_at=datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(updatedDate, updatedName, updatedKcal, updatedDurationMin, updatedDistance, id, userId);

  const updated = db.prepare(`SELECT * FROM activity_log WHERE id = ?`).get(id);
  return res.json(_toWire(updated));
}));

router.delete('/:id', requireScope('write:activity'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  const r = db.prepare(
    `UPDATE activity_log SET deleted_at = datetime('now') WHERE id = ? AND user_id = ? AND deleted_at IS NULL`
  ).run(id, userId);

  if (r.changes === 0) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  return res.json({ ok: true });
}));

function _toWire(row) {
  return {
    id:           row.id,
    date:         row.date,
    name:         row.name,
    kcal:         row.kcal,
    duration_min: row.duration_min || null,
    distance:     row.distance || null,
    source:       row.source,
    created_at:   row.created_at,
    updated_at:   row.updated_at,
  };
}

export default router;
