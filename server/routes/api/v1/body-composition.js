/**
 * /api/v1/body-composition — body composition log entries.
 *
 * GET /          list (scope: read:body_composition). Supports ?from= and ?to= filters.
 * GET /:date     get entry for a specific date (scope: read:body_composition).
 * POST /         create (scope: write:body_composition).
 * PUT /:date     upsert (scope: write:body_composition).
 * DELETE /:date  delete (scope: write:body_composition).
 */
import { Router } from 'express';
import db from '../../../db.js';
import { wrap } from '../../../logger.js';
import { requireScope } from '../../../middleware/bearer-auth.js';

const router = Router();

const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 90;

function _toWire(row) {
  return {
    id:             row.id,
    date:           row.date,
    weight_lbs:     row.weight_lbs,
    bmi:            row.bmi,
    body_fat_pct:   row.body_fat_pct,
    muscle_pct:     row.muscle_pct,
    water_pct:      row.water_pct,
    notes:          row.notes || null,
    source:         row.source || 'manual',
    created_at:     row.created_at,
    updated_at:     row.updated_at,
  };
}

function _parseOpt(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// GET / — list with optional date range
router.get('/', requireScope('read:body_composition'), wrap((req, res) => {
  const userId  = req.apiUser.id;
  const from    = String(req.query.from || '').trim();
  const to      = String(req.query.to   || '').trim();
  const limit   = Math.min(MAX_LIMIT, Math.max(1, Number(req.query.limit) || DEFAULT_LIMIT));
  const offset  = Math.max(0, Number(req.query.offset) || 0);

  const conds = ['user_id = ?'];
  const args  = [userId];

  if (from) { conds.push('date >= ?'); args.push(from); }
  if (to)   { conds.push('date <= ?'); args.push(to);   }

  const where  = conds.join(' AND ');
  const total  = db.prepare(`SELECT COUNT(*) AS c FROM body_composition WHERE ${where}`).get(...args).c;
  const rows   = db.prepare(
    `SELECT * FROM body_composition WHERE ${where} ORDER BY date DESC LIMIT ? OFFSET ?`
  ).all(...args, limit, offset);

  res.json({ items: rows.map(_toWire), total, limit, offset });
}));

// GET /:date — single entry
router.get('/:date', requireScope('read:body_composition'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const date   = String(req.params.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'date must be YYYY-MM-DD', code: 'validation_error' });
  }
  const row = db.prepare(
    `SELECT * FROM body_composition WHERE user_id = ? AND date = ?`
  ).get(userId, date);
  if (!row) return res.status(404).json({ error: 'Not found', code: 'not_found' });
  res.json(_toWire(row));
}));

// POST / — create
router.post('/', requireScope('write:body_composition'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const { date, weight_lbs, bmi, body_fat_pct, muscle_pct, water_pct, notes } = req.body;

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(String(date).trim())) {
    return res.status(400).json({ error: 'date is required (YYYY-MM-DD)', code: 'validation_error' });
  }

  const existing = db.prepare(
    `SELECT id FROM body_composition WHERE user_id = ? AND date = ?`
  ).get(userId, date.trim());
  if (existing) {
    return res.status(409).json({ error: 'Entry already exists for this date — use PUT to update', code: 'conflict' });
  }

  const r = db.prepare(`
    INSERT INTO body_composition (user_id, date, weight_lbs, bmi, body_fat_pct, muscle_pct, water_pct, notes, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'llm')
  `).run(
    userId,
    date.trim(),
    _parseOpt(weight_lbs),
    _parseOpt(bmi),
    _parseOpt(body_fat_pct),
    _parseOpt(muscle_pct),
    _parseOpt(water_pct),
    notes ? String(notes).trim() : null,
  );

  const created = db.prepare(`SELECT * FROM body_composition WHERE id = ?`).get(r.lastInsertRowid);
  return res.status(201).json(_toWire(created));
}));

// PUT /:date — upsert
router.put('/:date', requireScope('write:body_composition'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const date   = String(req.params.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'date must be YYYY-MM-DD', code: 'validation_error' });
  }

  const { weight_lbs, bmi, body_fat_pct, muscle_pct, water_pct, notes } = req.body;

  db.prepare(`
    INSERT INTO body_composition (user_id, date, weight_lbs, bmi, body_fat_pct, muscle_pct, water_pct, notes, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'llm')
    ON CONFLICT(user_id, date) DO UPDATE SET
      weight_lbs   = COALESCE(excluded.weight_lbs,   weight_lbs),
      bmi          = COALESCE(excluded.bmi,           bmi),
      body_fat_pct = COALESCE(excluded.body_fat_pct,  body_fat_pct),
      muscle_pct   = COALESCE(excluded.muscle_pct,    muscle_pct),
      water_pct    = COALESCE(excluded.water_pct,     water_pct),
      notes        = COALESCE(excluded.notes,         notes),
      updated_at   = datetime('now')
  `).run(
    userId,
    date,
    _parseOpt(weight_lbs),
    _parseOpt(bmi),
    _parseOpt(body_fat_pct),
    _parseOpt(muscle_pct),
    _parseOpt(water_pct),
    notes ? String(notes).trim() : null,
  );

  const row = db.prepare(`SELECT * FROM body_composition WHERE user_id = ? AND date = ?`).get(userId, date);
  return res.json(_toWire(row));
}));

// DELETE /:date — delete
router.delete('/:date', requireScope('write:body_composition'), wrap((req, res) => {
  const userId = req.apiUser.id;
  const date   = String(req.params.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'date must be YYYY-MM-DD', code: 'validation_error' });
  }

  const r = db.prepare(
    `DELETE FROM body_composition WHERE user_id = ? AND date = ?`
  ).run(userId, date);

  if (r.changes === 0) return res.status(404).json({ error: 'Not found', code: 'not_found' });
  return res.json({ ok: true });
}));

export default router;
