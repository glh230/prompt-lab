/**
 * Prompt CRUD + versioning routes.
 * Supports creating new versions from existing prompts (fork).
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { body, param, validationResult } = require('express-validator');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

// Helper: parse JSON columns safely
function parsePrompt(row) {
  if (!row) return null;
  return {
    ...row,
    variables: JSON.parse(row.variables || '[]'),
    tags: JSON.parse(row.tags || '[]'),
  };
}

// GET /api/prompts  — list all prompts visible to user
router.get('/', (req, res) => {
  const { tag, search } = req.query;
  let query = `
    SELECT p.*, u.name as owner_name
    FROM prompts p
    JOIN users u ON u.id = p.owner_id
    WHERE 1=1
  `;
  const params = [];

  if (search) {
    query += ` AND (p.name LIKE ? OR p.description LIKE ? OR p.content LIKE ?)`;
    const like = `%${search}%`;
    params.push(like, like, like);
  }

  if (tag) {
    query += ` AND p.tags LIKE ?`;
    params.push(`%"${tag}"%`);
  }

  query += ` ORDER BY p.updated_at DESC LIMIT 200`;

  const rows = db.prepare(query).all(...params);
  return res.json(rows.map(parsePrompt));
});

// GET /api/prompts/:id
router.get('/:id', [param('id').isUUID()], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const prompt = db.prepare(`
    SELECT p.*, u.name as owner_name
    FROM prompts p JOIN users u ON u.id = p.owner_id
    WHERE p.id = ?
  `).get(req.params.id);

  if (!prompt) return res.status(404).json({ error: 'Prompt not found' });
  return res.json(parsePrompt(prompt));
});

// GET /api/prompts/:id/versions — all versions (by parent lineage)
router.get('/:id/versions', [param('id').isUUID()], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const root = req.params.id;
  // Walk up to find root
  const rows = db.prepare(`
    WITH RECURSIVE lineage(id) AS (
      SELECT ? UNION ALL
      SELECT p.id FROM prompts p
      JOIN lineage l ON p.parent_id = l.id
    )
    SELECT p.*, u.name as owner_name FROM prompts p
    JOIN users u ON u.id = p.owner_id
    JOIN lineage l ON l.id = p.id
    ORDER BY p.version
  `).all(root);

  return res.json(rows.map(parsePrompt));
});

// POST /api/prompts
router.post(
  '/',
  [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('content').notEmpty().withMessage('Content is required'),
    body('variables').optional().isArray(),
    body('tags').optional().isArray(),
    body('description').optional().trim(),
  ],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { name, description = '', content, variables = [], tags = [] } = req.body;
    const id = uuidv4();

    db.prepare(`
      INSERT INTO prompts (id, name, description, content, variables, tags, version, owner_id)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(id, name, description, content, JSON.stringify(variables), JSON.stringify(tags), req.user.id);

    return res.status(201).json(parsePrompt(db.prepare('SELECT * FROM prompts WHERE id = ?').get(id)));
  }
);

// POST /api/prompts/:id/fork — create new version
router.post('/:id/fork', [param('id').isUUID()], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const parent = db.prepare('SELECT * FROM prompts WHERE id = ?').get(req.params.id);
  if (!parent) return res.status(404).json({ error: 'Parent prompt not found' });

  const { content, name, description, variables, tags } = { ...parent, ...req.body };
  const id = uuidv4();
  const newVersion = parent.version + 1;

  db.prepare(`
    INSERT INTO prompts (id, name, description, content, variables, tags, version, parent_id, owner_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    name || parent.name,
    description !== undefined ? description : parent.description,
    content || parent.content,
    JSON.stringify(variables || JSON.parse(parent.variables)),
    JSON.stringify(tags || JSON.parse(parent.tags)),
    newVersion,
    parent.id,
    req.user.id
  );

  return res.status(201).json(parsePrompt(db.prepare('SELECT * FROM prompts WHERE id = ?').get(id)));
});

// PATCH /api/prompts/:id
router.patch(
  '/:id',
  [
    param('id').isUUID(),
    body('name').optional().trim().notEmpty(),
    body('content').optional().notEmpty(),
  ],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const prompt = db.prepare('SELECT * FROM prompts WHERE id = ?').get(req.params.id);
    if (!prompt) return res.status(404).json({ error: 'Prompt not found' });
    if (prompt.owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const allowed = ['name', 'description', 'content', 'tags', 'variables'];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        updates[key] = Array.isArray(req.body[key])
          ? JSON.stringify(req.body[key])
          : req.body[key];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    const setClause = Object.keys(updates).map(k => `${k} = ?`).join(', ');
    db.prepare(`UPDATE prompts SET ${setClause}, updated_at = datetime('now') WHERE id = ?`)
      .run(...Object.values(updates), req.params.id);

    return res.json(parsePrompt(db.prepare('SELECT * FROM prompts WHERE id = ?').get(req.params.id)));
  }
);

// DELETE /api/prompts/:id
router.delete('/:id', [param('id').isUUID()], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const prompt = db.prepare('SELECT * FROM prompts WHERE id = ?').get(req.params.id);
  if (!prompt) return res.status(404).json({ error: 'Prompt not found' });
  if (prompt.owner_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized' });
  }

  db.prepare('DELETE FROM prompts WHERE id = ?').run(req.params.id);
  return res.status(204).send();
});

module.exports = router;
