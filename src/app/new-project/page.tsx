"use client";

import { useState } from "react";
import Link from "next/link";
import { BrainCircuit, Folder, Globe, Hammer, Layers, Palette, Rocket, Settings, Terminal } from "lucide-react";
import Shell from "@/components/Shell";
import { Badge, Button, Field, Panel } from "@/components/ui";
import { api } from "@/lib/client";

export default function NewProjectPage() {
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [workspace, setWorkspace] = useState("brainstorm");
  const [error, setError] = useState("");

  const createProject = async () => {
    if (!name.trim()) {
      setError("Project name is required");
      return;
    }
    if (!instructions.trim()) {
      setError("Project instructions are required");
      return;
    }

    try {
      const result: any = await api("projects", {
        action: "create",
        body: {
          name,
          goal: instructions,
          mode: workspace,
          status: "active",
          personality_name: "default",
          personality_role: "assistant",
          personality_traits: "analytical",
          personality_instructions: instructions,
          personality_style: "clear",
          personality_goals: "",
          personality_restrictions: "",
          files: [],
          skills: [],
          agents: [],
          tools: [],
          model_preferences: {},
        },
      });
      window.location.href = `/project/${result.project.id}`;
    } catch (err) {
      setError("Failed to create project. Please try again.");
    }
  };

  return (
    <Shell env="genesis" title="New Project">
      <div className="min-h-screen bg-background p-4 md:p-8">
        <h1 className="font-2xl font-bold mb-4">New Project</h1>

        <Panel>
          <h2 className="font-semibold mb-3">Project Name</h2>
          <Field label="Name">
            <input type="text" placeholder="e.g. Math Tutor" value={name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)} required className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground" />
          </Field>
        </Panel>

        <Panel>
          <h2 className="font-semibold mb-3">Project Instructions</h2>
          <Field label="Instructions">
            <textarea placeholder="Describe what this project should do..." rows={4} value={instructions} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setInstructions(e.target.value)} required className="w-full px-3 py-2 rounded-md border border-border bg-background text-foreground" />
          </Field>
        </Panel>

        <Panel>
          <h2 className="font-semibold mb-3">Starting Environment</h2>
          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="radio" name="workspace" value="absorb" checked={workspace === "absorb"} onChange={() => setWorkspace("absorb")} />
              <span>Absorb — Guided Learning</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="radio" name="workspace" value="brainstorm" checked={workspace === "brainstorm"} onChange={() => setWorkspace("brainstorm")} />
              <span>Brainstorm — Collaborative Thinking</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="radio" name="workspace" value="forge" checked={workspace === "forge"} onChange={() => setWorkspace("forge")} />
              <span>Forge — Building & Implementation</span>
            </label>
          </div>
        </Panel>

        <div className="mt-6 flex gap-3">
          <Button onClick={createProject} disabled={!name.trim() || !instructions.trim()}>
            Create Project
          </Button>
        </div>

        {error && (
          <div className="mt-3 p-2 rounded bg-error/10 text-error border border-error/20 text-sm">
            {error}
          </div>
        )}
      </div>
    </Shell>
  );
}