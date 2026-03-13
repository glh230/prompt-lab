/**
 * Integration tests for PromptLab API.
 * Uses an in-memory SQLite DB via environment override.
 */

process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-secret-key';
process.env.NODE_ENV = 'test';

const request = require('supertest');
const app = require('../src/server');

let token;
let promptAId, promptBId, experimentId;

const agent = request(app);

describe('Auth', () => {
  test('POST /api/auth/register — creates user and returns token', async () => {
    const res = await agent
      .post('/api/auth/register')
      .send({ email: 'alice@example.com', password: 'securePass1', name: 'Alice' });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.role).toBe('admin'); // first user
    token = res.body.token;
  });

  test('POST /api/auth/register — rejects duplicate email', async () => {
    const res = await agent
      .post('/api/auth/register')
      .send({ email: 'alice@example.com', password: 'anotherPass', name: 'Alice2' });
    expect(res.status).toBe(409);
  });

  test('POST /api/auth/login — returns token', async () => {
    const res = await agent
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'securePass1' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
  });

  test('POST /api/auth/login — rejects wrong password', async () => {
    const res = await agent
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'wrong' });
    expect(res.status).toBe(401);
  });

  test('GET /api/auth/me — returns user profile', async () => {
    const res = await agent
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.email).toBe('alice@example.com');
  });
});

describe('Prompts', () => {
  test('POST /api/prompts — creates prompt', async () => {
    const res = await agent
      .post('/api/prompts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Email Writer',
        content: 'Write a {{tone}} email to {{recipient}} about {{topic}}.',
        variables: ['tone', 'recipient', 'topic'],
        tags: ['email', 'communication'],
        description: 'Generic email drafter',
      });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.version).toBe(1);
    promptAId = res.body.id;
  });

  test('POST /api/prompts — creates second prompt', async () => {
    const res = await agent
      .post('/api/prompts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Email Writer v2',
        content: 'Compose a {{tone}} and concise email to {{recipient}} regarding {{topic}}. Keep it under 3 sentences.',
        variables: ['tone', 'recipient', 'topic'],
        tags: ['email', 'communication', 'concise'],
      });

    expect(res.status).toBe(201);
    promptBId = res.body.id;
  });

  test('GET /api/prompts — lists prompts', async () => {
    const res = await agent
      .get('/api/prompts')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThanOrEqual(2);
  });

  test('GET /api/prompts?search=email — filters', async () => {
    const res = await agent
      .get('/api/prompts?search=email')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThanOrEqual(2);
  });

  test('POST /api/prompts/:id/fork — creates versioned fork', async () => {
    const res = await agent
      .post(`/api/prompts/${promptAId}/fork`)
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'Write an even better {{tone}} email to {{recipient}} about {{topic}}.' });
    expect(res.status).toBe(201);
    expect(res.body.version).toBe(2);
    expect(res.body.parent_id).toBe(promptAId);
  });

  test('PATCH /api/prompts/:id — updates prompt', async () => {
    const res = await agent
      .patch(`/api/prompts/${promptAId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ description: 'Updated description' });
    expect(res.status).toBe(200);
    expect(res.body.description).toBe('Updated description');
  });

  test('GET /api/prompts/:id — gets single prompt', async () => {
    const res = await agent
      .get(`/api/prompts/${promptAId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.variables).toEqual(['tone', 'recipient', 'topic']);
  });

  test('Unauthenticated request rejected', async () => {
    const res = await agent.get('/api/prompts');
    expect(res.status).toBe(401);
  });
});

describe('Experiments', () => {
  test('POST /api/experiments — creates experiment', async () => {
    const res = await agent
      .post('/api/experiments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Email Tone A/B Test',
        prompt_a_id: promptAId,
        prompt_b_id: promptBId,
        model: 'gpt-4',
        input_vars: { tone: 'professional', recipient: 'Bob', topic: 'Q1 results' },
      });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    experimentId = res.body.id;
  });

  test('GET /api/experiments — lists experiments', async () => {
    const res = await agent
      .get('/api/experiments')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(1);
  });

  test('POST /api/experiments/:id/run — executes A/B test', async () => {
    const res = await agent
      .post(`/api/experiments/${experimentId}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.run_a).toBeDefined();
    expect(res.body.run_b).toBeDefined();
    expect(res.body.aggregated.a.runs).toBe(1);
    expect(res.body.aggregated.b.runs).toBe(1);
  });

  test('POST /api/experiments/:id/run — second run increments counts', async () => {
    const res = await agent
      .post(`/api/experiments/${experimentId}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.aggregated.a.runs).toBe(2);
  });

  test('GET /api/experiments/:id — returns experiment with runs', async () => {
    const res = await agent
      .get(`/api/experiments/${experimentId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.runs)).toBe(true);
    expect(res.body.runs.length).toBe(4); // 2 runs × 2 variants
  });
});

describe('Health', () => {
  test('GET /api/health returns ok', async () => {
    const res = await agent.get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});
