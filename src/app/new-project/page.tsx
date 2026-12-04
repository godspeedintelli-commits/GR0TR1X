"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, FolderKanban, Sparkles } from "lucide-react";
import Shell from "@/components/Shell";
import { Button, Field, Panel } from "@/components/ui";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { api } from "@/lib/client";

export default function NewProjectPage() {
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [restrictions, setRestrictions] = useState("");
  const [style, setStyle] = useState<"clear" | "concise" | "detailed">("clear");
  const [workspace, setWorkspace] = useState<"absorb" | "brainstorm" | "forge">("brainstorm");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const createProject = async () => {
    if (!name.trim()) {
      setError("Project name is required.");
      return;
    }
    if (!instructions.trim()) {
      setError("Project instructions are required.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const result = await api<{ project: { id: string } }>("projects", {
        method: "POST",
        action: "create",
        body: {
          name: name.trim(),
          goal: instructions.trim().slice(0, 480),
          mode: workspace,
          status: "active",
          personality_name: "default",
          personality_role: workspace === "forge" ? "engineer" : workspace === "absorb" ? "tutor" : "thinker",
          personality_traits: "analytical",
          personality_instructions: instructions.trim(),
          personality_style: style,
          personality_goals: instructions.trim().slice(0, 480),
          personality_restrictions: restrictions.trim(),
          files: [],
          skills: [],
          agents: [],
          tools: [],
          model_preferences: {},
        },
      });
      window.location.href = `/project/${result.project.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell env="genesis" title="New Project" subtitle="Reusable persona, instructions, and module launch context">
      <div className="stack" style={{ maxWidth: 820 }}>
        <div className="row wrap">
          <Link href="/" className="gx-btn gx-btn-ghost">
            <ArrowLeft className="h-4 w-4" /> Back to Workspaces
          </Link>
        </div>

        <Panel>
          <div className="stack">
            <div className="row">
              <FolderKanban className="h-4 w-4 text-[var(--accent)]" />
              <h2 className="gx-panel-title">Project Identity</h2>
            </div>
            <Field label="Project Name">
              <input
                type="text"
                className="gx-input"
                placeholder="e.g. Distributed Systems Study Kit"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </Field>
            <Field label="Project Instructions" hint="Applied automatically whenever this project is linked inside Absorb, Brainstorm, or Forge.">
              <textarea
                className="gx-textarea"
                placeholder="Describe goals, domain standards, grading criteria, or coding conventions..."
                rows={4}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                required
              />
            </Field>
            <div className="gx-grid gx-grid-2">
              <Field label="Response Style">
                <AnimatedSelect
                  ariaLabel="Response style"
                  value={style}
                  onValueChange={(value) => setStyle(value as "clear" | "concise" | "detailed")}
                  options={[
                    { value: "clear", label: "Clear & balanced" },
                    { value: "concise", label: "Concise" },
                    { value: "detailed", label: "Detailed" },
                  ]}
                />
              </Field>
              <Field label="Default Starting Module">
                <AnimatedSelect
                  ariaLabel="Default starting module"
                  value={workspace}
                  onValueChange={(value) => setWorkspace(value as "absorb" | "brainstorm" | "forge")}
                  options={[
                    { value: "absorb", label: "Absorb — Learning" },
                    { value: "brainstorm", label: "Brainstorm — Thinking" },
                    { value: "forge", label: "Forge — Building" },
                  ]}
                />
              </Field>
            </div>
            <Field label="Guardrails & Restrictions (optional)">
              <textarea
                className="gx-textarea"
                placeholder="e.g. Cite selected sources explicitly; never fabricate telemetry or benchmarks."
                rows={2}
                value={restrictions}
                onChange={(e) => setRestrictions(e.target.value)}
              />
            </Field>
            {error && <p className="gx-status-err">{error}</p>}
            <div className="row wrap">
              <Button onClick={createProject} disabled={busy || !name.trim() || !instructions.trim()}>
                <Sparkles className="h-4 w-4" />
                {busy ? "Creating…" : "Create Project"}
              </Button>
            </div>
          </div>
        </Panel>
      </div>
    </Shell>
  );
}