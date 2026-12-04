"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Boxes, Check, Cpu, Database, Download, Globe2, Layers3, LoaderCircle, LogOut, Monitor,
  Moon, Plug, RotateCcw, Settings2, ShieldCheck, Sliders, Sparkles, Sun, Trash2, User,
} from "lucide-react";
import Shell from "@/components/Shell";
import ProviderManager from "@/components/ProviderManager";
import ModelPreferences from "@/components/ModelPreferences";
import { AnimatedContent } from "@/components/reactbits";
import { Badge, Button, Field, Note, Panel, Slider, Toggle } from "@/components/ui";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { api, download, formatDate, signOut } from "@/lib/client";
import type { Controls } from "@/lib/types";
import { useAppearance } from "@/lib/theme";
import { FORCE_LOCKED_KEY, forcedLocked } from "@/components/PremiumGate";

type Prefs = Controls & { defaultProviderId: string; openMode?: boolean };
type Profile = { id: string; email: string; displayName: string; lens: string; plan: string; createdAt: string };
type Access = { key: string; name: string; route: string; description: string; plan: string; locked: boolean; testAccess: boolean; reason: string };
type Overview = { plan: string; testMode: boolean; features: Access[] };

const SECTIONS = [
  { id: "general", label: "General & Appearance", icon: Settings2, blurb: "Identity, theme and motion for the whole workspace." },
  { id: "providers", label: "AI Providers", icon: Plug, blurb: "Connect Groq, OpenRouter, NVIDIA NIM or any compatible endpoint." },
  { id: "models", label: "Model Preferences", icon: Layers3, blurb: "Choose which model answers each kind of request." },
  { id: "learning", label: "Learning Preferences", icon: Sliders, blurb: "How tutors teach across Absorb, Brainstorm and Forge." },
  { id: "memory", label: "Memory & Privacy", icon: Database, blurb: "What gr0tr1x remembers, and how to inspect it." },
  { id: "access", label: "Plan & Access", icon: ShieldCheck, blurb: "Premium surfaces and testing access." },
  { id: "data", label: "Data & Storage", icon: Boxes, blurb: "Export, backup and deletion." },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

export default function SettingsPage() {
  const { theme, motion, error: appearanceError, clearError, setTheme, setMotion } = useAppearance();
  const [section, setSection] = useState<SectionId>("general");
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [providers, setProviders] = useState<Awaited<ReturnType<typeof loadProviders>> | null>(null);
  const [access, setAccess] = useState<Overview | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState("");
  const [previewLocked, setPreviewLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  async function loadProviders() {
    return api<{
      providers: Parameters<typeof ProviderManager>[0]["data"]["providers"];
      presets: Parameters<typeof ProviderManager>[0]["data"]["presets"];
      security: Parameters<typeof ProviderManager>[0]["data"]["security"];
      routing: Parameters<typeof ModelPreferences>[0]["routing"];
    }>("providers");
  }

  const refreshProviders = useCallback(() => { void loadProviders().then(setProviders).catch((reason: Error) => setError(reason.message)); }, []);

  useEffect(() => {
    const hash = window.location.hash.replace("#", "") as SectionId;
    if (SECTIONS.some((entry) => entry.id === hash)) setSection(hash);
    const onHash = () => {
      const next = window.location.hash.replace("#", "") as SectionId;
      if (SECTIONS.some((entry) => entry.id === next)) setSection(next);
    };
    window.addEventListener("hashchange", onHash);
    void Promise.all([api<Prefs>("preferences"), api<Overview>("premium"), api<Profile>("profile"), loadProviders()])
      .then(([preferences, overview, user, providerData]) => {
        setPrefs({
          difficulty: preferences.difficulty, depth: preferences.depth, length: preferences.length, examples: preferences.examples,
          visuals: preferences.visuals, socratic: preferences.socratic, practice: preferences.practice, style: preferences.style,
          defaultProviderId: preferences.defaultProviderId ?? "",
        });
        setAccess(overview); setProfile(user); setName(user.displayName); setPreviewLocked(forcedLocked()); setProviders(providerData);
      })
      .catch((reason: Error) => setError(reason.message));
    return () => window.removeEventListener("hashchange", onHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function select(id: SectionId) {
    setSection(id);
    window.history.replaceState(null, "", `#${id}`);
    document.getElementById(`section-${id}`)?.scrollIntoView({ behavior: document.documentElement.dataset.motion === "reduced" ? "auto" : "smooth", block: "start" });
  }

  const isGuest = profile?.email.endsWith("@local.test") ?? false;

  async function savePrefs(next: Partial<Prefs>) {
    if (!prefs) return;
    const merged = { ...prefs, ...next };
    setPrefs(merged); setBusy(true); setError("");
    try {
      await api("preferences", { method: "PATCH", action: "update", body: { difficulty: merged.difficulty, depth: merged.depth, length: merged.length, examples: merged.examples, visuals: merged.visuals, socratic: merged.socratic, practice: merged.practice, style: merged.style } });
      flash("Learning defaults saved");
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  function flash(message: string) { setSaved(message); window.setTimeout(() => setSaved(""), 2400); }

  async function saveProfile() {
    if (!name.trim()) return;
    setBusy(true);
    try { const updated = await api<Profile>("profile", { method: "PATCH", action: "update", body: { displayName: name.trim() } }); setProfile(updated); flash("Profile updated"); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function exportAll() {
    setBusy(true);
    try { const data = await api<Record<string, unknown>>("memory"); download("gr0tr1x-data-export.json", JSON.stringify(data, null, 2)); flash("Export downloaded"); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function purge() {
    if (!window.confirm("Delete everything gr0tr1x holds for you — sessions, projects, debates, providers, evidence and memory? This cannot be undone.")) return;
    setBusy(true);
    try { await api("memory", { method: "DELETE", action: "purge" }); window.location.href = "/"; }
    catch (reason) { setError((reason as Error).message); setBusy(false); }
  }

  const providerCount = providers?.providers.length ?? 0;
  const connectedCount = providers?.providers.filter((entry) => entry.enabled && entry.hasKey && entry.status === "ready").length ?? 0;

  return (
    <Shell env="genesis" title="Settings">
      <div className="st-page">
        <header className="st-head">
          <div>
            <span className="st-eyebrow"><Settings2 size={13}/> GR0TR1X SETTINGS</span>
            <h1>Make it yours.</h1>
            <p>Appearance, AI providers, model routing, learning behaviour and your data — one place, saved to your account.</p>
          </div>
          {saved && <span className="st-saved"><Check size={14}/> {saved}</span>}
        </header>

        <div className="st-layout">
          <nav className="st-nav" aria-label="Settings sections">
            {SECTIONS.map((entry) => {
              const Icon = entry.icon;
              const active = section === entry.id;
              return (
                <button key={entry.id} type="button" className={`st-nav-item ${active ? "active" : ""}`} aria-current={active ? "page" : undefined} onClick={() => select(entry.id)}>
                  <span className="st-nav-icon"><Icon size={16}/></span>
                  <span className="st-nav-copy"><b>{entry.label}</b><small>{entry.blurb}</small></span>
                  {entry.id === "providers" && <span className="st-nav-badge">{connectedCount}/{providerCount}</span>}
                </button>
              );
            })}
          </nav>

          <AnimatedContent className="st-body" delay={0.04}>
            {error && <div className="gx-error" role="alert">{error}</div>}
            {providers && providers.security.storage === "ephemeral" && <Note tone="warn"><ShieldCheck size={15}/> {providers.security.warning}</Note>}

            <section id="section-general" className={`st-section ${section === "general" ? "active" : ""}`} aria-hidden={section !== "general"}>
              <Panel title="Appearance" subtitle="One preference for the entire application — every module, every page">
                <div className="gx-seg" role="group" aria-label="Global color theme">
                  <button type="button" aria-pressed={theme === "light"} className={theme === "light" ? "active" : ""} onClick={() => setTheme("light")}><Sun size={14}/> Light</button>
                  <button type="button" aria-pressed={theme === "dark"} className={theme === "dark" ? "active" : ""} onClick={() => setTheme("dark")}><Moon size={14}/> Dark</button>
                </div>
                <Toggle label="Reduce motion" description="Removes animated backgrounds and transitions; every feature stays available" checked={motion === "reduced"} onChange={(value) => setMotion(value ? "reduced" : "full")}/>
                {appearanceError && (
                  <div className="gx-error" role="alert">
                    {appearanceError}
                    <button type="button" onClick={clearError} aria-label="Dismiss appearance warning">×</button>
                  </div>
                )}
                <Note tone="info"><Monitor size={14}/> Saved to your account, so it follows you to other devices. There is no separate theme per module.</Note>
              </Panel>

              <Panel title="Identity" subtitle="How gr0tr1x addresses you">
                <div className="st-profile">
                  <span className="st-avatar">{(profile?.displayName ?? "G").slice(0, 1).toUpperCase()}</span>
                  <div className="st-profile-fields">
                    <Field label="Display name"><input className="gx-input" value={name} onChange={(event) => setName(event.target.value)} maxLength={60}/></Field>
                    <div className="st-profile-meta">
                      <span>{isGuest ? "Guest workspace on this device" : profile?.email}</span>
                      <span>{profile ? `Since ${formatDate(profile.createdAt)}` : ""}</span>
                      <Badge tone={profile?.plan === "premium" ? "good" : "neutral"}>{profile?.plan === "premium" ? "Premium" : "Free"}</Badge>
                    </div>
                  </div>
                </div>
                <div className="st-row-actions">
                  <Button variant="primary" onClick={() => void saveProfile()} disabled={busy || !name.trim() || name === profile?.displayName}><User size={15}/> Save</Button>
                  <Link href="/lenses" className="gx-btn gx-btn-ghost">Profession lens: {profile?.lens ?? "general"}</Link>
                  {isGuest ? <span className="st-hint">Sign-in is dormant while testing; workspaces save automatically.</span>
                    : <Button variant="ghost" onClick={() => void signOut()}><LogOut size={15}/> Sign out</Button>}
                </div>
              </Panel>
            </section>

            <section id="section-providers" className={`st-section ${section === "providers" ? "active" : ""}`} aria-hidden={section !== "providers"}>
              <Panel title="AI providers" subtitle="Connected endpoints are used by real requests across all three modules">
                {providers ? <ProviderManager data={providers} onChange={refreshProviders}/> : <div className="st-loading"><LoaderCircle size={16} className="gx-spin"/> Loading providers…</div>}
                <Note tone="info"><Globe2 size={14}/> Free-tier notes are what providers advertise, not a guarantee from gr0tr1x. Quotas and pricing change — check your provider account.</Note>
              </Panel>
            </section>

            <section id="section-models" className={`st-section ${section === "models" ? "active" : ""}`} aria-hidden={section !== "models"}>
              <Panel title="Model preferences" subtitle="Which model answers each kind of request, with automatic fallbacks">
                {providers ? <ModelPreferences routing={providers.routing} providers={providers.providers} onSaved={() => { refreshProviders(); }}/> : <div className="st-loading"><LoaderCircle size={16} className="gx-spin"/> Loading routing…</div>}
              </Panel>
              <Panel title="Registered agent overrides" subtitle="Individual agents can pin their own provider and model">
                <p className="st-copy">In Agent Studio you can give any specialist its own provider, model ID and tier. Those choices override the lanes above for that agent only — in Absorb, Brainstorm, Forge, Simulation Studio and debates.</p>
                <Link href="/agents/studio" className="gx-btn gx-btn-ghost"><Cpu size={15}/> Open Agent Studio</Link>
              </Panel>
            </section>

            <section id="section-learning" className={`st-section ${section === "learning" ? "active" : ""}`} aria-hidden={section !== "learning"}>
              <Panel title="Learning defaults" subtitle="These change how agents teach, not merely how they phrase answers">
                <div className="st-sliders">
                  <Slider label="Explanation difficulty" value={prefs?.difficulty ?? 3} onChange={(value) => void savePrefs({ difficulty: value })} format={(value) => `${value}/5`}/>
                  <Slider label="Technical depth" value={prefs?.depth ?? 3} onChange={(value) => void savePrefs({ depth: value })} format={(value) => `${value}/5`}/>
                  <Slider label="Explanation length" value={prefs?.length ?? 3} onChange={(value) => void savePrefs({ length: value })} format={(value) => `${value}/5`}/>
                  <Slider label="Examples per idea" min={0} max={6} value={prefs?.examples ?? 2} onChange={(value) => void savePrefs({ examples: value })}/>
                  <Slider label="Practice intensity" min={0} max={5} value={prefs?.practice ?? 3} onChange={(value) => void savePrefs({ practice: value })}/>
                  <Field label="Teaching style">
                    <AnimatedSelect
                      ariaLabel="Teaching style"
                      value={prefs?.style ?? "clear"}
                      onValueChange={(value) => void savePrefs({ style: value })}
                      options={[
                        { value: "clear", label: "Clear and direct" },
                        { value: "socratic", label: "Socratic" },
                        { value: "analogy", label: "Analogy heavy" },
                        { value: "rigorous", label: "Rigorous / academic" },
                        { value: "practical", label: "Practical and applied" },
                        { value: "visual", label: "Visual and intuitive" },
                      ]}
                    />
                  </Field>
                </div>
                <div className="st-toggles">
                  <Toggle label="Visual explanations" description="Ask for diagrams and mental models" checked={prefs?.visuals ?? true} onChange={(value) => void savePrefs({ visuals: value })}/>
                  <Toggle label="Socratic questioning" description="Questions instead of lectures" checked={prefs?.socratic ?? true} onChange={(value) => void savePrefs({ socratic: value })}/>
                </div>
                <Note tone="info">Applied to new Absorb sessions and used when adapting difficulty in any module.</Note>
              </Panel>
            </section>

            <section id="section-memory" className={`st-section ${section === "memory" ? "active" : ""}`} aria-hidden={section !== "memory"}>
              <Panel title="Memory" subtitle="gr0tr1x keeps one shared model of what you know">
                <ul className="st-bullets">
                  <li>Concepts carry separate recognition, explanation, application and transfer scores, built from evidence.</li>
                  <li>Lessons, thinking sessions, projects, simulations and notes can be imported into any module as context.</li>
                  <li>Nothing counts as mastery because a topic was merely discussed.</li>
                </ul>
                <div className="st-row-actions">
                  <Link href="/privacy" className="gx-btn gx-btn-ghost"><Database size={15}/> Inspect the learner model</Link>
                  <Link href="/vault" className="gx-btn gx-btn-ghost"><Sparkles size={15}/> Knowledge vault</Link>
                </div>
              </Panel>
            </section>

            <section id="section-access" className={`st-section ${section === "access" ? "active" : ""}`} aria-hidden={section !== "access"}>
              <Panel title="Plan & premium surfaces" subtitle="Settings itself is always available — including provider configuration">
                <div className="st-plan">
                  <div><small>Your plan</small><b>{access?.plan === "premium" ? "Premium" : "Free"}</b></div>
                  <Badge tone={access?.testMode ? "warn" : access?.plan === "premium" ? "good" : "neutral"}>{access?.testMode ? "test mode" : "enforced"}</Badge>
                </div>
                <ul className="st-feature-list">
                  {access?.features.map((feature) => (
                    <li key={feature.key}>
                      <div><b>{feature.name}</b><small>{feature.locked ? "Premium required" : feature.testAccess ? "Open for testing" : "Included with your plan"}</small></div>
                      <Link href={feature.route}>Open <RotateCcw size={12}/></Link>
                    </li>
                  ))}
                </ul>
                <Toggle
                  label="Preview the locked state"
                  description={access?.testMode ? "Inactive while test mode is on — nothing can be locked during testing" : "See the upgrade screen in this browser without changing server settings"}
                  checked={previewLocked && !access?.testMode}
                  onChange={(value) => { if (access?.testMode) return; setPreviewLocked(value); window.localStorage.setItem(FORCE_LOCKED_KEY, value ? "1" : "0"); }}
                />
                <Note tone="info"><ShieldCheck size={14}/> Provider keys and model preferences are never behind a paywall. Enforcement details are documented in <code>PREMIUM_AND_AUTH.md</code>.</Note>
              </Panel>
            </section>

            <section id="section-data" className={`st-section ${section === "data" ? "active" : ""}`} aria-hidden={section !== "data"}>
              <Panel title="Your data" subtitle="Everything stays yours">
                <p className="st-copy">Sessions, debates, generated simulations, provider configurations and evidence are stored in this deployment&apos;s PostgreSQL database. Provider API keys are stored encrypted and are never sent to the browser.</p>
                <div className="st-row-actions">
                  <Button variant="ghost" onClick={() => void exportAll()} disabled={busy}><Download size={15}/> Export everything (JSON)</Button>
                  <Button variant="danger" onClick={() => void purge()} disabled={busy}><Trash2 size={15}/> Delete all data</Button>
                </div>
                <Note tone="warn">Deletion removes sessions, projects, debates, providers and memory permanently. There is no recovery.</Note>
              </Panel>
            </section>
          </AnimatedContent>
        </div>
      </div>
    </Shell>
  );
}
