# PromptLab User Guide

## Getting Started

1. **Register** — Open PromptLab in your browser. Click "Register" and create your account. The first user automatically becomes an admin.
2. **Create a Prompt** — Click **+ New Prompt**. Give it a name, write your prompt content, and use `{{variable_name}}` for dynamic parts. Variables are auto-detected and shown as chips below the editor.
3. **Run an Experiment** — Switch to the **Experiments** tab and click **+ New Experiment**. Select two prompt variants (A and B) and a model.
4. **Analyze Results** — Open your experiment, fill in the variable values, and click **▶ Run Experiment**. Results show output, latency, and token count side by side.

## Prompt Templates

Variables use double-curly syntax:

```
Write a {{tone}} email to {{recipient}} about {{topic}}.
```

When running an experiment, the UI generates input fields for each detected variable.

## Versioning

- Click the **⑃ Fork** button on any prompt card to create a new version
- The fork gets the next version number (v2, v3, etc.) and links back to the parent
- Edit the forked version to try a new approach while keeping the original

## A/B Testing

1. Create two prompts (or fork an existing one)
2. Create an experiment selecting both prompts
3. Set input variables for the test case
4. Click **▶ Run Experiment** — both prompts are sent to the same model
5. Compare outputs, latency, and token usage
6. Run multiple times to build up aggregate statistics

## Tips

- **Tags** help organize prompts by use case (e.g., `email`, `code`, `summarization`)
- Use the **search bar** on the Prompts page to find prompts by name, description, or content
- Run the same experiment multiple times to get statistically meaningful averages
- The **Run History** table shows all past runs with timing and token data

## API Access

PromptLab exposes a full REST API. See `docs/openapi.yaml` or import into Postman/Insomnia.

**Authenticate:**
```bash
# Register
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"securePass123","name":"Alice"}'

# Use the returned token
TOKEN="eyJ..."
curl http://localhost:3000/api/prompts -H "Authorization: Bearer $TOKEN"
```
