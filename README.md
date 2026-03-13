# 🧪 PromptLab

> **Visual AI Prompt Engineering & A/B Testing Platform**

PromptLab lets you **version, manage, and A/B test your AI prompts** — like GitHub for prompts, with experiment analytics baked in. Teams building on LLMs can iterate faster, compare variants side by side, and track performance metrics over time.

![PromptLab Screenshot](docs/screenshot-placeholder.png)

---

## ✨ Features

- **Prompt Library** — Create, edit, tag, search, and version your prompts
- **Variable Templating** — Use `{{variable_name}}` syntax; variables auto-detected in the UI
- **Version Forking** — Fork any prompt to create an improved version with full lineage tracking
- **A/B Experiments** — Compare two prompt variants against the same model and input
- **Experiment Analytics** — Track avg latency, token count, run history, and human scores per variant
- **Multi-user** — JWT auth with admin/member roles; first registered user becomes admin
- **Dark UI** — Clean, responsive dark-mode interface with real-time feedback
- **REST API** — Full OpenAPI-documented API; swap in real LLM provider calls with one function

---

## 🚀 Quick Start

### Option A — Docker (recommended)

```bash
# 1. Copy env template
cp .env.example .env
# Edit .env: set JWT_SECRET to a strong random string

# 2. Start with Docker Compose
docker compose up -d

# 3. Open in browser
open http://localhost:3000
```

### Option B — Local Node.js

**Prerequisites:** Node.js ≥ 18

```bash
# Install backend dependencies
cd backend
npm install

# Set env vars
export JWT_SECRET="my-dev-secret"
export DB_PATH="../data/promptlab.db"
mkdir -p ../data

# Start server (serves frontend too)
npm start
# → API + frontend at http://localhost:3001
```

---

## 📁 Project Structure

```
prompt-lab/
├── backend/
│   ├── src/
│   │   ├── server.js          # Express app entry point
│   │   ├── db.js              # SQLite schema & connection
│   │   ├── routes/
│   │   │   ├── auth.js        # Register / Login / Me
│   │   │   ├── prompts.js     # CRUD + versioning
│   │   │   └── experiments.js # A/B test management & runs
│   │   └── middleware/
│   │       └── auth.js        # JWT middleware
│   └── tests/
│       └── api.test.js        # Integration tests (supertest)
├── frontend/
│   ├── index.html             # SPA shell
│   ├── css/app.css            # Dark theme styles
│   └── js/
│       ├── api.js             # Fetch wrapper / API client
│       └── app.js             # App logic & DOM
├── docs/
│   ├── openapi.yaml           # API specification
│   └── user-guide.md          # User guide
├── Dockerfile
├── docker-compose.yml
├── .env.example
└── .github/workflows/ci.yml   # GitHub Actions CI
```

---

## 🔌 Connecting Real LLMs

By default, PromptLab uses a **simulated LLM** (`simulateLLM()` in `backend/src/routes/experiments.js`). To wire up real providers, replace that function:

```js
// Example: OpenAI
const OpenAI = require('openai');
const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function callLLM(promptContent, variables, model) {
  const filled = promptContent.replace(/\{\{(\w+)\}\}/g, (_, k) => variables[k] || '');
  const start = Date.now();
  const res = await client.chat.completions.create({
    model,
    messages: [{ role: 'user', content: filled }],
  });
  return {
    output: res.choices[0].message.content,
    latency_ms: Date.now() - start,
    token_count: res.usage.total_tokens,
  };
}
```

Set `OPENAI_API_KEY` in your `.env` and you're live.

---

## 🧪 Running Tests

```bash
cd backend
npm test
# → Jest integration tests (uses in-memory SQLite)
# → Coverage report in coverage/
```

---

## 🔐 Security Notes

- JWT tokens expire after 7 days; use a strong `JWT_SECRET` (32+ chars)
- Passwords hashed with bcrypt (12 rounds)
- Input validated server-side via `express-validator`
- SQLite WAL mode for concurrency safety
- Docker runs as non-root `node` user

---

## 🛣️ Roadmap

- [ ] Real LLM provider integrations (OpenAI, Anthropic, Ollama)
- [ ] Shared prompt library (public/private visibility)
- [ ] Side-by-side diff view for prompt versions
- [ ] Automated scoring with GPT-4-as-judge
- [ ] Team workspaces & org management
- [ ] Export experiments as CSV/JSON
- [ ] Webhook notifications for run completion

---

## ⚠️ Known Limitations

- LLM calls are **simulated** — wire up real providers in `experiments.js`
- SQLite is suitable for small teams (<10 concurrent users); swap for PostgreSQL at scale
- No rate limiting on API endpoints (add `express-rate-limit` for production)
- No email verification on registration

---

## 📄 License

MIT License — see [LICENSE](LICENSE)

---

## 🤝 Contributing

1. Fork the repo
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Run tests: `cd backend && npm test`
4. Submit a PR

---

*Built with ❤️ by the daily-app-generator pipeline on 2026-03-13*
