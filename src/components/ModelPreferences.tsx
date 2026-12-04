"use client";

import { useState } from "react";
import { ArrowDownRight, Check, Layers3, LoaderCircle, Route } from "lucide-react";
import { Button, Note } from "@/components/ui";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { api } from "@/lib/client";
import type { ProviderView } from "@/components/ProviderManager";

export type RoutingPurpose = {
  id: string; label: string; description: string;
  providerId: string; model: string;
  primary: string | null; fallbacks: string[]; usingEnvironment: boolean;
};
export type RoutingPayload = {
  purposes: RoutingPurpose[]; defaultProviderId: string; providerFallbacks: string[];
  configured: number; usable: number; env: { openai: boolean; anthropic: boolean }; note: string;
};

export default function ModelPreferences({ routing, providers, onSaved }: { routing: RoutingPayload; providers: ProviderView[]; onSaved: () => void }) {
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [customOpen, setCustomOpen] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const candidates = providers.filter((provider) => provider.enabled);

  async function assign(purpose: string, patch: { providerId?: string; model?: string }, current: RoutingPurpose) {
    setSaving(purpose); setError(""); setNotice("");
    try {
      await api("preferences", { method: "PATCH", action: "update", body: { modelRoutes: { [purpose]: { providerId: patch.providerId ?? current.providerId, model: patch.model ?? current.model } } } });
      setNotice(`${current.label}: routing saved.`);
      onSaved();
    } catch (reason) { setError((reason as Error).message); }
    finally { setSaving(""); }
  }

  if (!routing.configured) {
    return <div className="st-empty"><Layers3 size={22}/><h3>No providers connected</h3>
      <p>Model preferences appear once you connect a provider. Until then every purpose uses {routing.env.openai || routing.env.anthropic ? "the server environment keys" : "gr0tr1x's labelled local scaffolds"}.</p>
    </div>;
  }

  return <div className="st-models-prefs">
    <div className="st-inline-note"><Route size={15}/><span>These selections are used by the actual AI requests in Absorb, Brainstorm and Forge — including registered agents, Simulation Studio and debates. If a provider fails, gr0tr1x tries the next one in the chain.</span></div>
    {error && <div className="gx-error" role="alert">{error}</div>}
    {notice && <Note tone="good"><Check size={14}/> {notice}</Note>}

    <ul className="st-route-list">
      {routing.purposes.map((purpose) => {
        const provider = providers.find((entry) => entry.id === purpose.providerId);
        const models = provider?.models ?? [];
        const isCustom = Boolean(purpose.model) && !models.some((model) => model.id === purpose.model);
        return <li key={purpose.id}>
          <div className="st-route-head">
            <div><b>{purpose.label}</b><small>{purpose.description}</small></div>
            {saving === purpose.id && <LoaderCircle size={14} className="gx-spin"/>}
          </div>
          <div className="st-route-controls">
            <AnimatedSelect
              ariaLabel={`Provider for ${purpose.label}`}
              value={purpose.providerId}
              disabled={busySaving(saving)}
              onValueChange={(nextProviderId) => void assign(purpose.id, { providerId: nextProviderId, model: "" }, purpose)}
              options={[
                { value: "", label: "Automatic — default provider chain" },
                ...candidates.map((entry) => ({
                  value: entry.id,
                  label: `${entry.name}${entry.hasKey ? "" : " (no key)"}${entry.id === routing.defaultProviderId ? " · workspace default" : ""}`,
                })),
              ]}
            />
            <AnimatedSelect
              ariaLabel={`Model for ${purpose.label}`}
              disabled={!purpose.providerId}
              value={purpose.model || (provider?.defaultModel && models.some((m) => m.id === provider.defaultModel) ? provider.defaultModel : "")}
              onValueChange={(nextModel) => void assign(purpose.id, { model: nextModel }, purpose)}
              options={[
                { value: "", label: provider?.defaultModel ? `Provider default · ${provider.defaultModel}` : "Provider default" },
                ...models.map((model) => ({ value: model.id, label: model.label })),
                ...(isCustom ? [{ value: purpose.model, label: `${purpose.model} · custom` }] : []),
              ]}
            />
            <button type="button" className="gx-btn gx-btn-ghost" onClick={() => setCustomOpen((items) => items.includes(purpose.id) ? items.filter((id) => id !== purpose.id) : [...items, purpose.id])}>
              {customOpen.includes(purpose.id) ? "Close" : "Custom ID"}
            </button>
          </div>
          {customOpen.includes(purpose.id) && <div className="st-route-custom">
            <input className="gx-input" placeholder="Exact model ID reported by the provider" defaultValue={isCustom ? purpose.model : ""}
              onChange={(event) => setDrafts((items) => ({ ...items, [purpose.id]: event.target.value }))}/>
            <Button variant="primary" className="gx-btn-sm" onClick={() => void assign(purpose.id, { model: (drafts[purpose.id] ?? "").trim() }, purpose)} disabled={!purpose.providerId || !(drafts[purpose.id] ?? "").trim()}>Use model</Button>
          </div>}
          <div className="st-route-chain">
            <span>First try</span><code>{purpose.primary ?? "local scaffolds"}</code>
            {purpose.fallbacks.length > 0 && <><ArrowDownRight size={12}/><span>Fallbacks</span>{purpose.fallbacks.slice(0, 4).map((entry) => <code key={entry}>{entry}</code>)}</>}
          </div>
        </li>;
      })}
    </ul>
    <p className="st-route-note">{routing.note}</p>
    <p className="st-route-note">Context limits and pricing are shown only when the provider reports them; gr0tr1x does not verify them.</p>
  </div>;
}

function busySaving(value: string) { return Boolean(value); }
