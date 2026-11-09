# AI providers, model routing and security

Managed in **Settings → AI Providers** and **Settings → Model Preferences**.
Settings is never behind the paywall — provider configuration must work for every
user, including guests in open mode.

## Supported providers

| Preset | Default base URL | Notes |
| --- | --- | --- |
| Groq | `https://api.groq.com/openai/v1` | Model list and free-tier policy are set by Groq. |
| OpenRouter | `https://openrouter.ai/api/v1` | `HTTP-Referer` / `X-Title` headers are sent automatically. |
| NVIDIA NIM | `https://integrate.api.nvidia.com/v1` | Model list comes from the endpoint. |
| Custom | any https URL | Anything exposing OpenAI-compatible routes. |

Free-tier labels say *what the provider advertises* and are explicitly marked
`verified: false`. gr0tr1x never claims unlimited free usage.

### Endpoint requirements for custom providers

The base URL is the version root (usually ending in `/v1`). gr0tr1x calls exactly two routes:

- `GET {base}/models` — connection test and model discovery
- `POST {base}/chat/completions` — generation (`model`, `messages[system,user]`, `max_tokens`, `temperature`)

Validation rejects: non-http(s) schemes, embedded credentials, query strings or
fragments, non-default ports, plain `http://` (keys must not cross the network in
clear text), and hostnames that resolve to loopback, RFC1918, link-local,
documentation ranges or cloud metadata (`169.254.169.254`). This is an SSRF guard,
because the request is made by the server, not the browser. To connect a provider on
a private network deliberately, set `ALLOW_PRIVATE_PROVIDER_HOSTS=1` — only do that on
a deployment you control.

## Keys and security

- Keys are encrypted with **AES-256-GCM** (`src/lib/secret-vault.ts`) and stored in
  `ai_providers.key_cipher` as `gxt1:<iv>:<tag>:<ciphertext>`.
- Key material comes from `APP_ENCRYPTION_KEY` (64 hex chars, or any string of 8+
  characters, SHA-256 derived), else a generated `.gr0tr1x/master.key` (mode 0600,
  gitignored), else an ephemeral in-memory key. Settings shows a warning in the
  ephemeral case, because keys must be re-entered after a restart.
- The API never returns a key. Clients receive `hasKey` and a masked hint
  (`••••last4`). Editing leaves the stored key untouched unless a replacement is sent;
  "Remove key" clears it.
- Provider errors are passed through `redact()`, which strips the key and any
  `Authorization: Bearer …` fragment before the message is stored or shown.
- `console` logging is likewise redacted.
- Requests use a 15s timeout for discovery and 60s for generation.

## Model routing

Seven purposes, each independently configurable (`preferences.modelRoutes`):

`general` · `reasoning` · `learning` · `coding` · `research` · `simulation` · `debate`

Tasks map onto them: Absorb teaching and review → `learning`; thinking and
summarising → `general`; mentor/challenger/plan/assess/grade → `reasoning`; Forge
code → `coding`; research → `research`; Simulation Studio agents → `simulation`;
debate turns (including the Judge) → `debate`.

`resolveCandidates()` (`src/lib/model-router.ts`) builds the chain:

1. the agent's own provider/model, set in Agent Studio
2. the saved route for that purpose
3. the workspace default provider
4. user-ordered fallback providers
5. remaining enabled providers
6. server-environment providers (`OPENAI_*`, `ANTHROPIC_*`, unchanged behaviour)
7. gr0tr1x's local engine — labelled `local-engine`, never presented as a model answer

`generate()` in `src/lib/ai.ts` walks the chain and returns the first success. On
total failure it reports which providers were tried instead of fabricating content.
The acting user is resolved through `AsyncLocalStorage`
(`src/lib/request-context.ts`), wrapped around every `/api/gx` dispatch, so existing
call sites in Absorb, Brainstorm, Forge, Simulation Studio and debates need no changes.

A provider with no selectable model is skipped, never guessed. A saved route pointing
at a disabled provider is refused; deleting a provider clears routes that referenced it.

## What may be displayed

Context limits and pricing are shown **only** when the provider's own `/models`
response reports them, with the fetch time. Discovery data is stored per model with
`source: "discovered"`; entries you add by hand are `source: "manual"`, survive later
discovery refreshes, and can be removed. A refresh drops entries the provider no
longer lists so the list cannot rot. No pricing or capability data is hardcoded or
inferred.

## Testing

    node --env-file=.env --import tsx --test tests/providers.test.ts   # crypto, SSRF guard, CRUD, routing
    npx playwright test tests/settings.browser.spec.ts                 # real UI against a live endpoint

The unit suite uses a controllable `fetch` so transport, redaction and fallback
ordering are verified without network access. The browser suite connects a provider
pointing at an unreachable host and asserts a genuine failure state, a masked key,
no raw key anywhere in the DOM, and a routing choice that persists across reload.
