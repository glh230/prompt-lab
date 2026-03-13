/**
 * PromptLab — Frontend Application Logic
 * Vanilla JS SPA with clean state management.
 */

'use strict';

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  user: null,
  prompts: [],
  experiments: [],
  currentExperiment: null,
};

// ── Toast ─────────────────────────────────────────────────────────────────────
let toastTimer;
function showToast(msg, type = 'success') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = `toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast hidden'; }, 3000);
}

// ── Auth ──────────────────────────────────────────────────────────────────────
function isLoggedIn() { return !!Api.getToken(); }

function saveUser(user) {
  state.user = user;
  localStorage.setItem('promptlab_user', JSON.stringify(user));
  document.getElementById('user-name').textContent = user.name;
}

function loadUser() {
  try {
    const u = localStorage.getItem('promptlab_user');
    if (u) { state.user = JSON.parse(u); document.getElementById('user-name').textContent = state.user.name; }
  } catch {}
}

// ── Page routing ──────────────────────────────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
  document.getElementById(id).classList.remove('hidden');
}

function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`page-${name}`).classList.remove('hidden');
  document.querySelector(`.nav-btn[data-page="${name}"]`).classList.add('active');
  if (name === 'prompts') loadPrompts();
  if (name === 'experiments') loadExperiments();
}

// ── Prompts ───────────────────────────────────────────────────────────────────
async function loadPrompts(search = '') {
  try {
    const params = search ? { search } : {};
    state.prompts = await Api.listPrompts(params);
    renderPrompts();
  } catch (e) { showToast(e.message, 'error'); }
}

function renderPrompts() {
  const grid = document.getElementById('prompt-list');
  if (!state.prompts.length) {
    grid.innerHTML = `<div class="empty-state"><div class="empty-icon">📝</div>No prompts yet. Create your first one!</div>`;
    return;
  }
  grid.innerHTML = state.prompts.map(p => `
    <div class="card" data-id="${p.id}">
      <div class="card-actions">
        <button class="btn btn-sm btn-secondary fork-btn" data-id="${p.id}" title="Fork">⑃</button>
        <button class="btn btn-sm btn-danger del-prompt-btn" data-id="${p.id}" title="Delete">✕</button>
      </div>
      <div class="card-title">${esc(p.name)} <span class="badge">v${p.version}</span></div>
      <div class="card-desc">${esc(p.description || 'No description')}</div>
      <div class="card-preview">${esc(p.content.slice(0, 120))}${p.content.length > 120 ? '…' : ''}</div>
      <div class="card-meta">
        ${(p.tags || []).map(t => `<span class="badge badge-primary">${esc(t)}</span>`).join('')}
        ${(p.variables || []).length ? `<span class="badge">${p.variables.length} var(s)</span>` : ''}
        <span class="badge" style="margin-left:auto;font-size:0.7rem">${p.owner_name}</span>
      </div>
    </div>
  `).join('');

  // Click to edit
  grid.querySelectorAll('.card').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('.card-actions')) return;
      openPromptModal(card.dataset.id);
    });
  });

  grid.querySelectorAll('.fork-btn').forEach(btn => {
    btn.addEventListener('click', e => { e.stopPropagation(); forkPrompt(btn.dataset.id); });
  });

  grid.querySelectorAll('.del-prompt-btn').forEach(btn => {
    btn.addEventListener('click', async e => {
      e.stopPropagation();
      if (!confirm('Delete this prompt?')) return;
      try {
        await Api.deletePrompt(btn.dataset.id);
        showToast('Prompt deleted');
        loadPrompts();
      } catch (err) { showToast(err.message, 'error'); }
    });
  });
}

function openPromptModal(id = null) {
  const modal = document.getElementById('prompt-modal');
  const form = document.getElementById('prompt-form');
  form.reset();
  document.getElementById('detected-vars').innerHTML = '';

  if (id) {
    const p = state.prompts.find(x => x.id === id);
    if (!p) return;
    document.getElementById('prompt-modal-title').textContent = 'Edit Prompt';
    document.getElementById('prompt-id').value = p.id;
    document.getElementById('prompt-name').value = p.name;
    document.getElementById('prompt-desc').value = p.description || '';
    document.getElementById('prompt-tags').value = (p.tags || []).join(', ');
    document.getElementById('prompt-content').value = p.content;
    detectVars(p.content);
  } else {
    document.getElementById('prompt-modal-title').textContent = 'New Prompt';
    document.getElementById('prompt-id').value = '';
  }

  modal.classList.remove('hidden');
}

function detectVars(text) {
  const matches = [...new Set([...text.matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]))];
  document.getElementById('detected-vars').innerHTML = matches.map(v => `<span class="var-chip">{{${v}}}</span>`).join('');
}

async function forkPrompt(id) {
  const p = state.prompts.find(x => x.id === id);
  if (!p) return;
  try {
    const forked = await Api.forkPrompt(id, { content: p.content });
    showToast(`Forked as v${forked.version}. Now editing fork.`);
    await loadPrompts();
    openPromptModal(forked.id);
  } catch (e) { showToast(e.message, 'error'); }
}

// ── Experiments ───────────────────────────────────────────────────────────────
async function loadExperiments() {
  try {
    state.experiments = await Api.listExperiments();
    renderExperiments();
  } catch (e) { showToast(e.message, 'error'); }
}

function renderExperiments() {
  const grid = document.getElementById('experiment-list');
  document.getElementById('exp-detail').classList.add('hidden');
  grid.classList.remove('hidden');

  if (!state.experiments.length) {
    grid.innerHTML = `<div class="empty-state"><div class="empty-icon">🔬</div>No experiments yet. Create one to start A/B testing!</div>`;
    return;
  }

  grid.innerHTML = state.experiments.map(e => {
    const agg = e.results || {};
    const hasRuns = agg.a && agg.a.runs > 0;
    return `
    <div class="card" data-id="${e.id}">
      <div class="card-actions">
        <button class="btn btn-sm btn-danger del-exp-btn" data-id="${e.id}" title="Delete">✕</button>
      </div>
      <div class="card-title">${esc(e.name)}</div>
      <div class="card-desc">${esc(e.description || 'No description')}</div>
      <div class="card-meta">
        <span class="badge badge-primary">${esc(e.model)}</span>
        <span class="badge ${e.status === 'running' ? 'badge-success' : ''}">${e.status}</span>
        ${hasRuns ? `<span class="badge">A: ${agg.a.runs} runs</span><span class="badge">B: ${agg.b.runs} runs</span>` : ''}
      </div>
      <div style="margin-top:0.5rem;font-size:0.8rem;color:var(--text-muted)">
        A: ${esc(e.prompt_a_name)} vs B: ${esc(e.prompt_b_name)}
      </div>
    </div>`;
  }).join('');

  grid.querySelectorAll('.card').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('.card-actions')) return;
      openExperiment(card.dataset.id);
    });
  });

  grid.querySelectorAll('.del-exp-btn').forEach(btn => {
    btn.addEventListener('click', async e => {
      e.stopPropagation();
      if (!confirm('Delete this experiment?')) return;
      try {
        await Api.deleteExperiment(btn.dataset.id);
        showToast('Experiment deleted');
        loadExperiments();
      } catch (err) { showToast(err.message, 'error'); }
    });
  });
}

async function openExperiment(id) {
  try {
    const exp = await Api.getExperiment(id);
    state.currentExperiment = exp;

    document.getElementById('experiment-list').classList.add('hidden');
    const detail = document.getElementById('exp-detail');
    detail.classList.remove('hidden');

    document.getElementById('exp-detail-name').textContent = exp.name;
    document.getElementById('exp-detail-model').textContent = exp.model;
    const statusBadge = document.getElementById('exp-detail-status');
    statusBadge.textContent = exp.status;
    statusBadge.className = `badge badge-status ${exp.status === 'running' ? 'badge-success' : ''}`;

    // Fetch prompt content
    const [pa, pb] = await Promise.all([Api.getPrompt(exp.prompt_a_id), Api.getPrompt(exp.prompt_b_id)]);

    document.getElementById('variant-a-name').textContent = pa.name + ` (v${pa.version})`;
    document.getElementById('variant-a-content').textContent = pa.content;
    document.getElementById('variant-b-name').textContent = pb.name + ` (v${pb.version})`;
    document.getElementById('variant-b-content').textContent = pb.content;

    // Aggregate stats
    const agg = exp.results || {};
    renderVariantStats('variant-a-stats', agg.a);
    renderVariantStats('variant-b-stats', agg.b);

    // Detect all variables from both prompts
    const allVars = [...new Set([
      ...[...pa.content.matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]),
      ...[...pb.content.matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]),
    ])];

    const varsForm = document.getElementById('input-vars-form');
    varsForm.innerHTML = allVars.length ? allVars.map(v => `
      <div class="var-field">
        <label>{{${v}}}</label>
        <input type="text" class="var-input" data-var="${v}" value="${esc((exp.input_vars || {})[v] || '')}" placeholder="${v}" />
      </div>
    `).join('') : '<p style="color:var(--text-muted);font-size:0.85rem">No variables detected in prompts.</p>';

    // Render run history
    renderRunHistory(exp.runs || []);

    // Hide old result
    document.getElementById('run-result').classList.add('hidden');
    document.getElementById('run-status').textContent = '';

  } catch (e) { showToast(e.message, 'error'); }
}

function renderVariantStats(elId, stats) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!stats || !stats.runs) { el.innerHTML = '<span style="color:var(--text-muted);font-size:0.8rem">No runs yet</span>'; return; }
  el.innerHTML = `
    <span>Runs: <span class="stat-val">${stats.runs}</span></span>
    <span>Avg latency: <span class="stat-val">${Math.round(stats.avg_latency_ms)}ms</span></span>
    <span>Avg tokens: <span class="stat-val">${Math.round(stats.avg_tokens)}</span></span>
  `;
}

function renderRunHistory(runs) {
  const tbody = document.getElementById('runs-tbody');
  if (!runs.length) { tbody.innerHTML = '<tr><td colspan="5" style="color:var(--text-muted);text-align:center">No runs yet</td></tr>'; return; }
  tbody.innerHTML = [...runs].reverse().map(r => `
    <tr>
      <td><span class="badge ${r.variant === 'A' ? 'badge-primary' : 'badge-warning'}">${r.variant}</span></td>
      <td>${r.latency_ms}ms</td>
      <td>${r.token_count}</td>
      <td>${r.score !== null && r.score !== undefined ? r.score.toFixed(1) : '—'}</td>
      <td style="color:var(--text-muted);font-size:0.78rem">${new Date(r.created_at + 'Z').toLocaleString()}</td>
    </tr>
  `).join('');
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function esc(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function closeModal(modal) { modal.classList.add('hidden'); }

// ── Event Wiring ──────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {

  // ── Init ──────────────────────────────────────────────────────────────────
  if (isLoggedIn()) {
    loadUser();
    showScreen('main-screen');
    showPage('prompts');
  } else {
    showScreen('auth-screen');
  }

  // ── Auth tab toggle ───────────────────────────────────────────────────────
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById('login-form').classList.toggle('hidden', tab.dataset.tab !== 'login');
      document.getElementById('register-form').classList.toggle('hidden', tab.dataset.tab !== 'register');
      document.getElementById('auth-error').classList.add('hidden');
    });
  });

  // ── Login ─────────────────────────────────────────────────────────────────
  document.getElementById('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = document.getElementById('auth-error');
    errEl.classList.add('hidden');
    try {
      const { token, user } = await Api.login(
        document.getElementById('login-email').value,
        document.getElementById('login-password').value
      );
      Api.setToken(token);
      saveUser(user);
      showScreen('main-screen');
      showPage('prompts');
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  // ── Register ──────────────────────────────────────────────────────────────
  document.getElementById('register-form').addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = document.getElementById('auth-error');
    errEl.classList.add('hidden');
    try {
      const { token, user } = await Api.register(
        document.getElementById('reg-email').value,
        document.getElementById('reg-password').value,
        document.getElementById('reg-name').value
      );
      Api.setToken(token);
      saveUser(user);
      showScreen('main-screen');
      showPage('prompts');
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  // ── Logout ────────────────────────────────────────────────────────────────
  document.getElementById('logout-btn').addEventListener('click', () => {
    Api.clearToken();
    state.user = null;
    showScreen('auth-screen');
  });

  // ── Nav ───────────────────────────────────────────────────────────────────
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => showPage(btn.dataset.page));
  });

  // ── New Prompt ────────────────────────────────────────────────────────────
  document.getElementById('new-prompt-btn').addEventListener('click', () => openPromptModal());

  document.getElementById('prompt-content').addEventListener('input', e => detectVars(e.target.value));

  document.getElementById('prompt-form').addEventListener('submit', async e => {
    e.preventDefault();
    const id = document.getElementById('prompt-id').value;
    const tags = document.getElementById('prompt-tags').value
      .split(',').map(t => t.trim()).filter(Boolean);
    const content = document.getElementById('prompt-content').value;
    const variables = [...new Set([...content.matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]))];

    const data = {
      name: document.getElementById('prompt-name').value,
      description: document.getElementById('prompt-desc').value,
      content,
      tags,
      variables,
    };

    try {
      if (id) {
        await Api.updatePrompt(id, data);
        showToast('Prompt updated');
      } else {
        await Api.createPrompt(data);
        showToast('Prompt created');
      }
      closeModal(document.getElementById('prompt-modal'));
      loadPrompts();
    } catch (err) { showToast(err.message, 'error'); }
  });

  // ── Prompt modal close ────────────────────────────────────────────────────
  document.getElementById('prompt-modal').querySelectorAll('.modal-close, .modal-cancel, .modal-overlay').forEach(el => {
    el.addEventListener('click', () => closeModal(document.getElementById('prompt-modal')));
  });

  // ── Prompt search ─────────────────────────────────────────────────────────
  let searchTimer;
  document.getElementById('prompt-search').addEventListener('input', e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadPrompts(e.target.value), 300);
  });

  // ── New Experiment ────────────────────────────────────────────────────────
  document.getElementById('new-exp-btn').addEventListener('click', async () => {
    // Populate prompt selects
    try {
      const prompts = await Api.listPrompts();
      const selectA = document.getElementById('exp-prompt-a');
      const selectB = document.getElementById('exp-prompt-b');
      const opts = prompts.map(p => `<option value="${p.id}">${esc(p.name)} v${p.version}</option>`).join('');
      selectA.innerHTML = opts;
      selectB.innerHTML = opts;
      if (prompts.length > 1) selectB.selectedIndex = 1;
    } catch {}
    document.getElementById('exp-modal').classList.remove('hidden');
  });

  document.getElementById('exp-modal').querySelectorAll('.modal-close, .modal-cancel, .modal-overlay').forEach(el => {
    el.addEventListener('click', () => closeModal(document.getElementById('exp-modal')));
  });

  document.getElementById('exp-form').addEventListener('submit', async e => {
    e.preventDefault();
    const data = {
      name: document.getElementById('exp-name').value,
      description: document.getElementById('exp-desc').value,
      prompt_a_id: document.getElementById('exp-prompt-a').value,
      prompt_b_id: document.getElementById('exp-prompt-b').value,
      model: document.getElementById('exp-model').value,
    };

    try {
      await Api.createExperiment(data);
      showToast('Experiment created');
      closeModal(document.getElementById('exp-modal'));
      document.getElementById('exp-form').reset();
      loadExperiments();
    } catch (err) { showToast(err.message, 'error'); }
  });

  // ── Back from experiment detail ───────────────────────────────────────────
  document.getElementById('back-to-experiments').addEventListener('click', () => {
    document.getElementById('exp-detail').classList.add('hidden');
    document.getElementById('experiment-list').classList.remove('hidden');
    loadExperiments();
  });

  // ── Run Experiment ────────────────────────────────────────────────────────
  document.getElementById('run-exp-btn').addEventListener('click', async () => {
    if (!state.currentExperiment) return;

    const varInputs = document.querySelectorAll('.var-input');
    const vars = {};
    varInputs.forEach(inp => { vars[inp.dataset.var] = inp.value; });

    const btn = document.getElementById('run-exp-btn');
    const status = document.getElementById('run-status');
    btn.disabled = true;
    btn.textContent = '⏳ Running…';
    status.textContent = 'Sending prompts to model…';

    try {
      const result = await Api.runExperiment(state.currentExperiment.id, vars);

      // Show results
      document.getElementById('result-a-output').textContent = result.run_a.output;
      document.getElementById('result-a-meta').innerHTML = `⏱ ${result.run_a.latency_ms}ms &nbsp;|&nbsp; 🔤 ${result.run_a.token_count} tokens`;
      document.getElementById('result-b-output').textContent = result.run_b.output;
      document.getElementById('result-b-meta').innerHTML = `⏱ ${result.run_b.latency_ms}ms &nbsp;|&nbsp; 🔤 ${result.run_b.token_count} tokens`;
      document.getElementById('run-result').classList.remove('hidden');

      // Update aggregate stats
      renderVariantStats('variant-a-stats', result.aggregated.a);
      renderVariantStats('variant-b-stats', result.aggregated.b);

      // Refresh runs history
      const exp = await Api.getExperiment(state.currentExperiment.id);
      state.currentExperiment = exp;
      renderRunHistory(exp.runs || []);

      status.textContent = '✅ Run complete';
      showToast('Experiment run complete');
    } catch (err) {
      status.textContent = `Error: ${err.message}`;
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = '▶ Run Experiment';
    }
  });

});
