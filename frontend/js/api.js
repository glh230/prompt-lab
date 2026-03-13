/**
 * PromptLab API client.
 * Wraps fetch with auth headers, error handling, and base URL config.
 */

const API_BASE = window.location.origin + '/api';

const Api = (() => {
  function getToken() {
    return localStorage.getItem('promptlab_token');
  }

  function setToken(t) {
    localStorage.setItem('promptlab_token', t);
  }

  function clearToken() {
    localStorage.removeItem('promptlab_token');
    localStorage.removeItem('promptlab_user');
  }

  async function request(method, path, body) {
    const token = getToken();
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (res.status === 204) return null;

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data.error || (data.errors && data.errors[0]?.msg) || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  }

  return {
    getToken,
    setToken,
    clearToken,

    // Auth
    register: (email, password, name) => request('POST', '/auth/register', { email, password, name }),
    login:    (email, password)        => request('POST', '/auth/login',    { email, password }),
    me:       ()                       => request('GET',  '/auth/me'),

    // Prompts
    listPrompts:  (params = {}) => {
      const qs = new URLSearchParams(params).toString();
      return request('GET', `/prompts${qs ? '?' + qs : ''}`);
    },
    getPrompt:    (id)          => request('GET',    `/prompts/${id}`),
    createPrompt: (data)        => request('POST',   '/prompts', data),
    updatePrompt: (id, data)    => request('PATCH',  `/prompts/${id}`, data),
    deletePrompt: (id)          => request('DELETE', `/prompts/${id}`),
    forkPrompt:   (id, data)    => request('POST',   `/prompts/${id}/fork`, data),

    // Experiments
    listExperiments:  ()         => request('GET',    '/experiments'),
    getExperiment:    (id)       => request('GET',    `/experiments/${id}`),
    createExperiment: (data)     => request('POST',   '/experiments', data),
    runExperiment:    (id, vars) => request('POST',   `/experiments/${id}/run`, { input_vars: vars }),
    deleteExperiment: (id)       => request('DELETE', `/experiments/${id}`),
    scoreRun:         (expId, runId, score) =>
      request('POST', `/experiments/${expId}/runs/${runId}/score`, { score }),

    // Health
    health: () => request('GET', '/health'),
  };
})();
