"use client";

import { useState } from "react";
import { CheckCircle2, Eye, KeyRound, LoaderCircle, Pencil, Plus, Radar, RefreshCw, Star, Trash2, Unplug, XCircle } from "lucide-react";
import { Badge, Button, Field, Note } from "@/components/ui";
import { api } from "@/lib/client";

export type ProviderModel = { id: string; label: string; contextLength?: number | null; pricing?: { prompt?: string; completion?: string; currency?: string } | null; source: string; reportedAt?: string };
export type ProviderView = {
  id: string; name: string; preset: string; baseUrl: string; hasKey: boolean; keyHint: string; status: string;
  lastError: string; lastTestAt: string | null; latencyMs: number; enabled: boolean; defaultModel: string;
  models: ProviderModel[]; modelsSource: string; isDefault: boolean; freeTier: { label: string; detail: string; verified: boolean } | null;
};
export type Preset = { id: string; name: string; baseUrl: string; supportsDiscovery: boolean; freeTier: { label: string; detail: string; verified: boolean } };
export type ProvidersPayload = { providers: ProviderView[]; presets: Preset[]; security: { storage: string; warning: string; algorithm: string; clientsSee: string } };

const STATUS: Record<string, { tone: "good" | "warn" | "bad" | "neutral"; label: string }> = {
  ready: { tone: "good", label: "Connected" },
  error: { tone: "bad", label: "Failing" },
  untested: { tone: "warn", label: "Not tested" },
};

export default function ProviderManager({ data, onChange }: { data: ProvidersPayload; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", baseUrl: "", apiKey: "", defaultModel: "", preset: "custom" });
  const [modelsFor, setModelsFor] = useState<string | null>(null);
  const [manualModel, setManualModel] = useState({ id: "", label: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function start(preset: Preset | null) {
    setEditing(null); setModelsFor(null); setError("");
    setAdding(preset?.id ?? "custom");
    setForm({ name: preset && preset.id !== "custom" ? preset.name : "", baseUrl: preset?.baseUrl ?? "", apiKey: "", defaultModel: "", preset: preset?.id ?? "custom" });
  }

  async function submit() {
    setBusy(true); setError(""); setNotice("");
    try {
      if (editing) {
        await api("providers", { method: "PATCH", action: "update", id: editing, body: { name: form.name, baseUrl: form.baseUrl, defaultModel: form.defaultModel, ...(form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}) } });
        setNotice("Provider updated.");
      } else {
        const created = await api<{ provider: { id: string } }>("providers", { method: "POST", action: "create", body: { ...form, apiKey: form.apiKey.trim() || undefined } });
        if (form.apiKey.trim()) {
          await api("providers", { method: "POST", action: "test", id: created.provider.id }).catch((reason: Error) => { setNotice(`Saved. Test connection: ${reason.message}`); return null; });
        }
        setNotice("Provider saved to your workspace.");
      }
      setAdding(null); setEditing(null); setForm({ name: "", baseUrl: "", apiKey: "", defaultModel: "", preset: "custom" });
      onChange();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function act(action: string, provider: ProviderView, body: Record<string, unknown> = {}, quiet = false) {
    setBusy(true); setError(""); if (!quiet) setNotice("");
    try {
      if (action === "test") {
        const result = await api<{ modelCount: number; latencyMs: number }>("providers", { method: "POST", action, id: provider.id, body });
        setNotice(`Connection OK — ${result.modelCount} models reported in ${result.latencyMs}ms.`);
      } else if (action === "set-default") {
        await api("providers", { method: "POST", action, id: provider.id, body: { providerId: provider.id } });
        // routing preview must refresh too, so the chain labels stay truthful
        setNotice(`${provider.name} is now the fallback for every purpose without its own route.`);
      } else if (action === "model-remove" || action === "model-add") {
        await api("providers", { method: "POST", action, id: provider.id, body });
      } else {
        await api("providers", { method: action === "delete" ? "DELETE" : "PATCH", action, id: provider.id, body });
      }
      onChange();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  const formPreset = data.presets.find((entry) => entry.id === (adding ?? form.preset));

  return <div className="st-providers">
    <div className="st-inline-note"><KeyRound size={15}/><span><b>{data.security.algorithm}.</b> Keys are stored server-side and never sent to the browser — {data.security.clientsSee}. {data.security.storage === "ephemeral" ? "Set APP_ENCRYPTION_KEY so keys survive restarts." : `Key source: ${data.security.storage}.`}</span></div>
    {data.security.warning && <Note tone="warn">{data.security.warning}</Note>}

    <div className="st-preset-row">
      {data.presets.map((preset) => <button type="button" key={preset.id} className="st-preset" onClick={() => start(preset)}>
        <Plus size={13}/>{preset.name}{preset.baseUrl && <code>{new URL(preset.baseUrl).hostname}</code>}
      </button>)}
    </div>

    {(adding || editing) && <div className="st-form">
      <div className="st-form-head"><h4>{editing ? "Edit provider" : `Connect ${formPreset?.name ?? "a provider"}`}</h4><button onClick={() => { setAdding(null); setEditing(null); }} aria-label="Close provider form"><XCircle size={16}/></button></div>
      <p className="st-form-help">gr0tr1x calls the standard <code>/models</code> and <code>/chat/completions</code> endpoints on this base URL. No mock connection is ever recorded.</p>
      <div className="st-form-grid">
        <Field label="Provider name"><input className="gx-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Groq production key" maxLength={60}/></Field>
        <Field label="API base URL" hint={formPreset?.baseUrl ? "Preset default applied — edit if you proxy it." : "Any OpenAI-compatible https endpoint."}>
          <input className="gx-input" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} placeholder="https://api.example.com/v1" maxLength={300}/>
        </Field>
        <Field label={editing ? "Replace API key (optional)" : "API key"} hint={editing ? "Leave blank to keep the stored key. Keys are never shown again." : "Encrypted at rest; visible only as a masked hint."}>
          <input className="gx-input" type="password" autoComplete="off" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} placeholder={editing ? "••••••••  (unchanged)" : "gsk_…"} maxLength={400}/>
        </Field>
        <Field label="Default model (optional)" hint="Used when a purpose has no explicit model."><input className="gx-input" value={form.defaultModel} onChange={(e) => setForm({ ...form, defaultModel: e.target.value })} placeholder="llama-3.3-70b-versatile" maxLength={140}/></Field>
      </div>
      {formPreset && formPreset.id !== "custom" && <div className="st-free-tier"><Badge tone={formPreset.freeTier.verified ? "good" : "warn"}>{formPreset.freeTier.label}</Badge><p>{formPreset.freeTier.detail}</p></div>}
      <div className="st-form-actions"><Button onClick={() => { setAdding(null); setEditing(null); }}>Cancel</Button><Button variant="primary" onClick={() => void submit()} disabled={busy || form.name.trim().length < 2 || !form.baseUrl.trim()}>{busy ? <LoaderCircle size={15} className="gx-spin"/> : <CheckCircle2 size={15}/>} {editing ? "Save changes" : "Connect provider"}</Button></div>
    </div>}

    {error && <div className="gx-error" role="alert">{error}</div>}
    {notice && <Note tone="good">{notice}</Note>}

    {data.providers.length ? data.providers.map((provider) => <article className="st-provider" key={provider.id}>
      <header>
        <div className="st-provider-id">
          <span className={`st-status-dot ${(provider.enabled ? provider.status : "off")}`}/>
          <div><b>{provider.name}</b><small>{provider.baseUrl}</small></div>
        </div>
        <div className="st-provider-tags">
          {provider.isDefault && <Badge tone="accent"><Star size={11}/> default</Badge>}
          <Badge tone={STATUS[provider.enabled ? provider.status : "untested"]?.tone ?? "neutral"}>{provider.enabled ? STATUS[provider.status]?.label ?? provider.status : "disabled"}</Badge>
        </div>
      </header>

      <div className="st-provider-meta">
        <span>{provider.hasKey ? <><Eye size={13}/> key stored <code>{provider.keyHint}</code></> : <><Unplug size={13}/> no usable key</>}</span>
        <span><Radar size={13}/> {provider.models.length} model{provider.models.length === 1 ? "" : "s"} · {provider.modelsSource}</span>
        {provider.latencyMs > 0 && <span>{provider.latencyMs}ms · tested {provider.lastTestAt ? new Date(provider.lastTestAt).toLocaleString() : "never"}</span>}
      </div>
      {provider.lastError && <p className="st-provider-error">{provider.lastError}</p>}
      {provider.freeTier && <p className="st-provider-free">Free tier: {provider.freeTier.label}. {provider.freeTier.detail}</p>}

      <footer>
        <button type="button" className={`gx-btn gx-btn-ghost ${provider.isDefault ? "selected" : ""}`} onClick={() => void act("set-default", provider)} disabled={busy || !provider.hasKey || !provider.enabled}><Star size={14}/>{provider.isDefault ? "Workspace default" : "Set as default"}</button>
        <button type="button" className="gx-btn gx-btn-ghost" onClick={() => void act("test", provider)} disabled={busy || !provider.hasKey}>{busy ? <LoaderCircle size={14} className="gx-spin"/> : <RefreshCw size={14}/>} Test &amp; discover</button>
        <button type="button" className="gx-btn gx-btn-ghost" onClick={() => setModelsFor(modelsFor === provider.id ? null : provider.id)}><Eye size={14}/> Models</button>
        <button type="button" className="gx-btn gx-btn-ghost" onClick={() => { setAdding(null); setEditing(provider.id); setModelsFor(null); setForm({ name: provider.name, baseUrl: provider.baseUrl, apiKey: "", defaultModel: provider.defaultModel, preset: provider.preset }); }}><Pencil size={14}/> Edit</button>
        <button type="button" className="gx-btn gx-btn-ghost" disabled={busy} onClick={() => void act("update", provider, { enabled: !provider.enabled }, true)}>{provider.enabled ? "Disable" : "Enable"}</button>
        <button type="button" className="gx-btn gx-btn-danger" disabled={busy} onClick={() => { if (window.confirm(`Remove ${provider.name}? Model routes that use it return to automatic.`)) void act("delete", provider); }}><Trash2 size={14}/> Delete</button>
      </footer>

      {modelsFor === provider.id && <div className="st-models">
        <div className="st-models-head"><span>Models {provider.defaultModel ? `· default: ${provider.defaultModel}` : "· no default selected"}</span><small>Context and pricing appear only when the provider itself reports them.</small></div>
        <ul>
          {provider.models.map((model) => <li key={model.id}>
            <button type="button" className={provider.defaultModel === model.id ? "selected" : ""} onClick={() => void act("update", provider, { defaultModel: provider.defaultModel === model.id ? "" : model.id }, true)} title="Use as this provider's default model">
              <span className="st-radio">{provider.defaultModel === model.id ? <CheckCircle2 size={12}/> : null}</span>
              <span className="st-model-name"><b>{model.label}</b><code>{model.id}</code></span>
              <span className="st-model-meta">
                {model.source === "manual" && <Badge tone="neutral">manual</Badge>}
                {typeof model.contextLength === "number" && <span>{model.contextLength.toLocaleString()} ctx</span>}
                {model.pricing?.prompt !== undefined && <span>${model.pricing.prompt}/1k in</span>}
                {model.pricing?.completion !== undefined && <span>${model.pricing.completion}/1k out</span>}
              </span>
            </button>
            <button type="button" aria-label={`Remove ${model.id}`} onClick={() => void act("model-remove", provider, { modelId: model.id }, true)}><XCircle size={13}/></button>
          </li>)}
          {!provider.models.length && <li className="st-models-empty">No models listed yet. Run <b>Test &amp; discover</b>, or add an ID manually below.</li>}
        </ul>
        <div className="st-model-add">
          <input className="gx-input" value={manualModel.id} onChange={(e) => setManualModel({ ...manualModel, id: e.target.value })} placeholder="model ID (for example meta-llama/llama-3.1-70b-instruct)" maxLength={140}/>
          <input className="gx-input" value={manualModel.label} onChange={(e) => setManualModel({ ...manualModel, label: e.target.value })} placeholder="Label (optional)" maxLength={80}/>
          <Button onClick={() => { const id = manualModel.id.trim(); if (!id) return; void act("model-add", provider, { modelId: id, label: manualModel.label.trim() }); setManualModel({ id: "", label: "" }); }} disabled={busy || !manualModel.id.trim()}><Plus size={14}/> Add model</Button>
        </div>
      </div>}
    </article>) : <div className="st-empty"><Unplug size={22}/><h3>No providers connected</h3><p>Connect Groq, OpenRouter, NVIDIA NIM or any OpenAI-compatible endpoint. Until then gr0tr1x uses labelled local scaffolds.</p></div>}
  </div>;
}
