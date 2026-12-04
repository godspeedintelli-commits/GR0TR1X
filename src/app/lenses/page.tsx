"use client";

import { useEffect, useState } from "react";
import { Check, LoaderCircle, Plus, Telescope } from "lucide-react";
import Shell from "@/components/Shell";
import { AnimatedContent, SpotlightTiltCard } from "@/components/reactbits";
import { Badge, Button, Field, Note, Panel } from "@/components/ui";
import { api } from "@/lib/client";
import { LENSES, type Lens } from "@/lib/lenses";

type CustomLens = { id: string; name: string; blurb: string; focus: string[] };

export default function LensesPage() {
  const [current, setCurrent] = useState("general");
  const [custom, setCustom] = useState<CustomLens[]>([]);
  const [name, setName] = useState("");
  const [blurb, setBlurb] = useState("");
  const [focus, setFocus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      const [lens, prefs] = await Promise.all([
        api<{ lens: string }>("lens"),
        api<{ customLenses?: CustomLens[] }>("preferences"),
      ]);
      setCurrent(lens.lens);
      setCustom(prefs.customLenses ?? []);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function choose(id: string) {
    setBusy(true);
    setError("");
    try {
      await api("lens", { method: "POST", action: "update", body: { lens: id } });
      setCurrent(id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addCustom() {
    if (name.trim().length < 2) {
      setError("Give your lens a name.");
      return;
    }
    setBusy(true);
    try {
      const entry: CustomLens = {
        id: `custom-${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        name: name.trim(),
        blurb: blurb.trim() || "A lens you defined yourself.",
        focus: focus.split(",").map((item) => item.trim()).filter(Boolean),
      };
      const next = [...custom, entry];
      await api("preferences", { method: "PATCH", action: "update", body: { customLenses: next } });
      setCustom(next);
      setName("");
      setBlurb("");
      setFocus("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const all: Lens[] = [
    ...LENSES,
    ...custom.map((entry) => ({
      id: entry.id,
      name: entry.name,
      blurb: entry.blurb,
      accent: "#6c8f7c",
      focus: entry.focus,
      terminology: [],
      assignments: [],
      objectives: [],
    })),
  ];

  return (
    <Shell env="genesis" title="Profession Lenses">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <Telescope size={14} /> PROFESSION LENSES
            </span>
            <h1>Shape it around <em>your work.</em></h1>
            <p>
              A lens changes the examples, terminology and assignments gr0tr1x uses. Everything still works without one —
              this is tailoring, not a requirement.
            </p>
          </div>
        </header>

        {error && <div className="gx-error">{error}</div>}

        <AnimatedContent delay={0.04}>
          <div className="gx-lens-grid">
            {all.map((lens) => (
              <SpotlightTiltCard key={lens.id} className="rounded-xl" maxTilt={2.5} accentColor={`${lens.accent}24`}>
                <article className={`gx-lens h-full ${current === lens.id ? "active" : ""}`} style={{ ["--lens" as string]: lens.accent }}>
                  <header>
                    <b>{lens.name}</b>
                    {current === lens.id && <Badge tone="good">active</Badge>}
                  </header>
                  <p>{lens.blurb}</p>
                  {lens.focus.length > 0 && (
                    <ul className="gx-lens-focus">
                      {lens.focus.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                  {lens.assignments.length > 0 && (
                    <div className="gx-lens-assign">
                      <small>Typical assignment</small>
                      <p>{lens.assignments[0]}</p>
                    </div>
                  )}
                  <Button
                    variant={current === lens.id ? "ghost" : "primary"}
                    onClick={() => void choose(lens.id)}
                    disabled={busy || current === lens.id}
                  >
                    {current === lens.id ? (
                      <>
                        <Check size={14} /> In use
                      </>
                    ) : (
                      "Use this lens"
                    )}
                  </Button>
                </article>
              </SpotlightTiltCard>
            ))}
          </div>
        </AnimatedContent>

        <Panel title="Create your own lens" subtitle="For a role, a hobby, or a specific project">
          <div className="gx-columns">
            <div>
              <Field label="Name">
                <input className="gx-input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Game developer" maxLength={60} />
              </Field>
              <Field label="What is it for?">
                <input className="gx-input" value={blurb} onChange={(event) => setBlurb(event.target.value)} placeholder="Building small games with sharp game feel." maxLength={200} />
              </Field>
              <Field label="Focus areas" hint="Comma separated.">
                <input className="gx-input" value={focus} onChange={(event) => setFocus(event.target.value)} placeholder="Game loops, physics, player feel, tooling" />
              </Field>
              <Button variant="primary" onClick={() => void addCustom()} disabled={busy}>
                {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Plus size={15} />} Add lens
              </Button>
            </div>
            <div>
              <Note tone="info">
                <Telescope size={14} /> Your lens is applied to lessons, thinking prompts and assignments across the
                platform. You can change or remove it at any time.
              </Note>
            </div>
          </div>
        </Panel>
      </div>
    </Shell>
  );
}
