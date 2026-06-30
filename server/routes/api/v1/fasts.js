/**
 * /api/v1/fasts — intermittent fasting CRUD endpoint.
 *
 * GET /          list (scope: read:fasts). Supports ?active=1 for active fasts.
 * GET /:id       single fast by id (scope: read:fasts)
 * POST /         create a fast (scope: write:fasts)
 * PUT /:id       partial update (scope: write:fasts)
 * DELETE /:id    soft delete (scope: write:fasts)
 */
import { Router } from 'express';
import db from '../../../db.js';
import { wrap } from '../../../logger.js';
import { requireScope } from '../../../middleware/bearer-auth.js';

const router = Router();

const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 100;

router.get('/', requireScope('read:fasts'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(req.query.limit) || DEFAULT_LIMIT));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const activeOnly = req.query.active === '1';

  const conds = ['user_id = ?', 'deleted_at IS NULL'];
  const args = [userId];

  if (activeOnly) {
    conds.push('end_at IS NULL');
  }

  const where = conds.join(' AND ');

  const totalRow = db.prepare(`SELECT COUNT(*) AS c FROM fasts WHERE ${where}`).get(...args);
  const rows = db.prepare(
    `SELECT * FROM fasts WHERE ${where} ORDER BY start_at DESC LIMIT ? OFFSET ?`
  ).all(...args, limit, offset);

  res.json({
    items: rows.map(_toWire),
    total: totalRow.c,
    limit,
    offset,
  });
}));

router.get('/:id', requireScope('read:fasts'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }
  const row = db.prepare(
    `SELECT * FROM fasts WHERE id = ? AND user_id = ? AND deleted_at IS NULL`
  ).get(id, userId);
  if (!row) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }
  res.json(_toWire(row));
}));

router.post('/', requireScope('write:fasts'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const { start_at, end_at, goal_hours, notes } = req.body;

  if (!start_at || typeof start_at !== 'string' || !start_at.trim()) {
    return res.status(400).json({ error: 'start_at is required', code: 'validation_error' });
  }

  const r = db.prepare(
    `INSERT INTO fasts (user_id, start_at, end_at, goal_hours, notes)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    userId,
    start_at.trim(),
    end_at || null,
    typeof goal_hours === 'number' ? goal_hours : 16,
    notes || null,
  );

  const created = db.prepare(`SELECT * FROM fasts WHERE id = ?`).get(r.lastInsertRowid);
  return res.status(201).json(_toWire(created));
}));

router.put('/:id', requireScope('write:fasts'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  const existing = db.prepare(
    `SELECT * FROM fasts WHERE id = ? AND user_id = ? AND deleted_at IS NULL`
  ).get(id, userId);
  if (!existing) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  const { start_at, end_at, goal_hours, notes } = req.body;

  const updatedStartAt = start_at !== undefined ? start_at.trim() : existing.start_at;
  const updatedEndAt = end_at !== undefined ? (end_at || null) : existing.end_at;
  const updatedGoalHours = goal_hours !== undefined ? goal_hours : existing.goal_hours;
  const updatedNotes = notes !== undefined ? (notes || null) : existing.notes;

  db.prepare(
    `UPDATE fasts SET start_at=?, end_at=?, goal_hours=?, notes=?, updated_at=datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(updatedStartAt, updatedEndAt, updatedGoalHours, updatedNotes, id, userId);

  const updated = db.prepare(`SELECT * FROM fasts WHERE id = ?`).get(id);
  return res.json(_toWire(updated));
}));

router.delete('/:id', requireScope('write:fasts'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  const r = db.prepare(
    `UPDATE fasts SET deleted_at = datetime('now') WHERE id = ? AND user_id = ? AND deleted_at IS NULL`
  ).run(id, userId);

  if (r.changes === 0) {
    return res.status(404).json({ error: 'Not found', code: 'not_found' });
  }

  return res.json({ ok: true });
}));

function _toWire(row) {
  return {
    id:         row.id,
    start_at:   row.start_at,
    end_at:     row.end_at || null,
    goal_hours: row.goal_hours,
    notes:      row.notes || null,
    active:     row.end_at == null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export default router;
