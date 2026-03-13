/**
 * Experiment routes — create A/B experiments, run them (mock LLM), record results.
 * In production, replace simulateLLM() with real provider calls.
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { body, param, validationResult } = require('express-validator');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

// ── Mock LLM simulator ────────────────────────────────────────────────────────
// Replace with: OpenAI / Anthropic / Ollama client calls using process.env keys
function simulateLLM(prompt, variables) {
  const filled = prompt.replace(/\{\{(\w+)\}\}/g, (_, key) => variables[key] || `<${key}>`);
  const words = filled.split(' ').length;
  const latencyMs = 200 + Math.floor(Math.random() * 800);
  const tokenCount = Math.ceil(words * 1.3);

  return {
    output: `[Simulated LLM response for prompt: "${filled.slice(0, 80)}..."]`,
    latency_ms: latencyMs,
    token_count: tokenCount,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function parseExp(row) {
  if (!row) return null;
  return {
    ...row,
    input_vars: JSON.parse(row.input_vars || '{}'),
    results: JSON.parse(row.results || '{}'),
  };
}

// GET /api/experiments
router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT e.*, u.name as owner_name,
           pa.name as prompt_a_name, pb.name as prompt_b_name
    FROM experiments e
    JOIN users u ON u.id = e.owner_id
    JOIN prompts pa ON pa.id = e.prompt_a_id
    JOIN prompts pb ON pb.id = e.prompt_b_id
    ORDER BY e.updated_at DESC LIMIT 100
  `).all();
  return res.json(rows.map(parseExp));
});

// GET /api/experiments/:id
router.get('/:id', [param('id').isUUID()], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const exp = db.prepare(`
    SELECT e.*, u.name as owner_name,
           pa.name as prompt_a_name, pb.name as prompt_b_name
    FROM experiments e
    JOIN users u ON u.id = e.owner_id
    JOIN prompts pa ON pa.id = e.prompt_a_id
    JOIN prompts pb ON pb.id = e.prompt_b_id
    WHERE e.id = ?
  `).get(req.params.id);

  if (!exp) return res.status(404).json({ error: 'Experiment not found' });

  const runs = db.prepare('SELECT * FROM runs WHERE experiment_id = ? ORDER BY created_at DESC').all(req.params.id);
  return res.json({ ...parseExp(exp), runs });
});

// POST /api/experiments
router.post(
  '/',
  [
    body('name').trim().notEmpty(),
    body('prompt_a_id').isUUID(),
    body('prompt_b_id').isUUID(),
    body('model').optional().isString(),
    body('input_vars').optional().isObject(),
  ],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { name, description = '', prompt_a_id, prompt_b_id, model = 'gpt-4', input_vars = {} } = req.body;

    const pa = db.prepare('SELECT id FROM prompts WHERE id = ?').get(prompt_a_id);
    const pb = db.prepare('SELECT id FROM prompts WHERE id = ?').get(prompt_b_id);
    if (!pa) return res.status(400).json({ error: 'prompt_a_id not found' });
    if (!pb) return res.status(400).json({ error: 'prompt_b_id not found' });

    const id = uuidv4();
    db.prepare(`
      INSERT INTO experiments (id, name, description, prompt_a_id, prompt_b_id, model, status, input_vars, owner_id)
      VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)
    `).run(id, name, description, prompt_a_id, prompt_b_id, model, JSON.stringify(input_vars), req.user.id);

    return res.status(201).json(parseExp(db.prepare('SELECT * FROM experiments WHERE id = ?').get(id)));
  }
);

// POST /api/experiments/:id/run — execute the A/B test
router.post('/:id/run', [param('id').isUUID()], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const exp = db.prepare('SELECT * FROM experiments WHERE id = ?').get(req.params.id);
  if (!exp) return res.status(404).json({ error: 'Experiment not found' });
  if (exp.owner_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized' });
  }

  const promptA = db.prepare('SELECT * FROM prompts WHERE id = ?').get(exp.prompt_a_id);
  const promptB = db.prepare('SELECT * FROM prompts WHERE id = ?').get(exp.prompt_b_id);
  const vars = { ...JSON.parse(exp.input_vars || '{}'), ...(req.body.input_vars || {}) };

  const resultA = simulateLLM(promptA.content, vars);
  const resultB = simulateLLM(promptB.content, vars);

  const runIdA = uuidv4();
  const runIdB = uuidv4();

  db.prepare(`
    INSERT INTO runs (id, experiment_id, variant, input, output, latency_ms, token_count)
    VALUES (?, ?, 'A', ?, ?, ?, ?)
  `).run(runIdA, exp.id, promptA.content, resultA.output, resultA.latency_ms, resultA.token_count);

  db.prepare(`
    INSERT INTO runs (id, experiment_id, variant, input, output, latency_ms, token_count)
    VALUES (?, ?, 'B', ?, ?, ?, ?)
  `).run(runIdB, exp.id, promptB.content, resultB.output, resultB.latency_ms, resultB.token_count);

  // Aggregate results
  const allRuns = db.prepare('SELECT * FROM runs WHERE experiment_id = ?').all(exp.id);
  const aRuns = allRuns.filter(r => r.variant === 'A');
  const bRuns = allRuns.filter(r => r.variant === 'B');

  const avg = (arr, key) => arr.length ? (arr.reduce((s, r) => s + r[key], 0) / arr.length) : 0;
  const aggregated = {
    a: { runs: aRuns.length, avg_latency_ms: avg(aRuns, 'latency_ms'), avg_tokens: avg(aRuns, 'token_count') },
    b: { runs: bRuns.length, avg_latency_ms: avg(bRuns, 'latency_ms'), avg_tokens: avg(bRuns, 'token_count') },
  };

  db.prepare(`UPDATE experiments SET status = 'running', results = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(JSON.stringify(aggregated), exp.id);

  return res.json({
    experiment_id: exp.id,
    run_a: { id: runIdA, ...resultA },
    run_b: { id: runIdB, ...resultB },
    aggregated,
  });
});

// POST /api/experiments/:id/runs/:runId/score — score a specific run
router.post('/:id/runs/:runId/score',
  [param('id').isUUID(), param('runId').isUUID(), body('score').isFloat({ min: 0, max: 10 })],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const run = db.prepare('SELECT * FROM runs WHERE id = ? AND experiment_id = ?').get(req.params.runId, req.params.id);
    if (!run) return res.status(404).json({ error: 'Run not found' });

    db.prepare('UPDATE runs SET score = ? WHERE id = ?').run(req.body.score, run.id);
    return res.json({ id: run.id, score: req.body.score });
  }
);

// DELETE /api/experiments/:id
router.delete('/:id', [param('id').isUUID()], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const exp = db.prepare('SELECT * FROM experiments WHERE id = ?').get(req.params.id);
  if (!exp) return res.status(404).json({ error: 'Experiment not found' });
  if (exp.owner_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized' });
  }

  db.prepare('DELETE FROM experiments WHERE id = ?').run(req.params.id);
  return res.status(204).send();
});

module.exports = router;
