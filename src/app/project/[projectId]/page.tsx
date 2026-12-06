"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Archive, BookOpen, BrainCircuit, CheckCircle2, Hammer, Plus, Save, Trash2 } from "lucide-react";
import Shell from "@/components/Shell";
import { Badge, Button, Field, Panel } from "@/components/ui";
import { api } from "@/lib/client";

type Project = {
  id: string;
  name: string;
  goal?: string;
  mode: string;
  status: string;
  created_at: string;
  files: unknown[] | string;
  skills: unknown[] | string;
  agents: unknown[] | string;
  personality_name: string;
  personality_role: string;
  personality_traits: string;
  personality_style: string;
  personality_goals: string;
  personality_instructions: string;
  personality_restrictions: string;
};

type Task = {
  id: string;
  title: string;
  instructions?: string;
  created_at: string;
};

function safeArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export default function ProjectPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = String(params.projectId ?? "");
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [editName, setEditName] = useState("");
  const [editInstructions, setEditInstructions] = useState("");
  const [editRestrictions, setEditRestrictions] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadTasks = useCallback(async (id: string) => {
    try {
      const result = await api<{ tasks: Task[] }>("tasks", { action: "list", query: { projectId: id } });
      if (result.tasks) setTasks(result.tasks);
    } catch {
      // Optional tasks list
    }
  }, []);

  const loadProject = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError("");
    try {
      const result = await api<{ project: Project }>("projects", { action: "get", id: projectId });
      if (result.project) {
        setProject(result.project);
        setEditName(result.project.name);
        setEditInstructions(result.project.personality_instructions ?? "");
        setEditRestrictions(result.project.personality_restrictions ?? "");
        await loadTasks(projectId);
      } else {
        setError("Project not found.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load project.");
    } finally {
      setLoading(false);
    }
  }, [projectId, loadTasks]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  const saveProject = async () => {
    if (!project || !editName.trim()) return;
    setSaving(true);
    setNotice("");
    setError("");
    try {
      const result = await api<{ project: Project }>("projects", {
        method: "PATCH",
        action: "update",
        id: project.id,
        body: {
          name: editName.trim(),
          goal: editInstructions.trim().slice(0, 480),
          personality_instructions: editInstructions.trim(),
          personality_restrictions: editRestrictions.trim(),
        },
      });
      setProject(result.project);
      setNotice("Project settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update project.");
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async () => {
    if (!project) return;
    const nextStatus = project.status === "archived" ? "active" : "archived";
    const result = await api<{ project: Project }>("projects", {
      method: "PATCH",
      action: "update",
      id: project.id,
      body: { status: nextStatus },
    });
    setProject(result.project);
    setNotice(nextStatus === "archived" ? "Project archived." : "Project restored to active.");
  };

  const deleteProject = async () => {
    if (!project) return;
    await api("projects", { method: "DELETE", action: "delete", id: project.id });
    router.push("/");
  };

  const createTask = async () => {
    if (!project) return;
    const title = taskTitle.trim() || `Milestone ${tasks.length + 1}`;
    try {
      const result = await api<{ task: Task }>("tasks", {
        method: "POST",
        action: "create",
        body: {
          projectId: project.id,
          title,
          instructions: editInstructions || project.personality_instructions,
          personality_name: project.personality_name,
          personality_role: project.personality_role,
          personality_traits: project.personality_traits,
          personality_style: project.personality_style,
          personality_goals: project.personality_goals,
          personality_restrictions: editRestrictions || project.personality_restrictions,
        },
      });
      if (result.task) {
        setTasks((prev) => [result.task, ...prev]);
        setTaskTitle("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create task.");
    }
  };

  if (loading) {
    return (
      <Shell env="genesis" title="Loading project">
        <Panel>
          <p className="muted">Loading project context…</p>
        </Panel>
      </Shell>
    );
  }

  if (!project) {
    return (
      <Shell env="genesis" title="Project Not Found">
        <Panel>
          {error && <p className="gx-status-err">{error}</p>}
          <p className="muted" style={{ marginBottom: 14 }}>
            The requested project could not be located in your workspace.
          </p>
          <Link href="/" className="gx-btn gx-btn-primary">
            <ArrowLeft className="h-4 w-4" /> Back to Workspaces
          </Link>
        </Panel>
      </Shell>
    );
  }

  const fileList = safeArray(project.files);
  const skillList = safeArray(project.skills);
  const agentList = safeArray(project.agents);

  return (
    <Shell env="genesis" title={project.name} subtitle={`Project context · Default module: ${project.mode}`}>
      <div className="stack">
        <div className="row wrap">
          <Link href="/" className="gx-btn gx-btn-ghost">
            <ArrowLeft className="h-4 w-4" /> Home
          </Link>
          <Badge tone={project.status === "active" ? "good" : "warn"}>{project.status}</Badge>
          <span className="spacer" />
          <Link href={`/workspaces?module=absorb&projectId=${project.id}`} className="gx-btn gx-btn-secondary">
            <BookOpen className="h-4 w-4" /> Open in Absorb
          </Link>
          <Link href={`/workspaces?module=brainstorm&projectId=${project.id}`} className="gx-btn gx-btn-secondary">
            <BrainCircuit className="h-4 w-4" /> Open in Brainstorm
          </Link>
          <Link href={`/workspaces?module=forge&projectId=${project.id}`} className="gx-btn gx-btn-primary">
            <Hammer className="h-4 w-4" /> Open in Forge
          </Link>
        </div>

        <div className="gx-grid gx-grid-2">
          <Panel>
            <div className="stack">
              <h3 className="gx-panel-title">Instructions & Guardrails</h3>
              <Field label="Project Name">
                <input className="gx-input" value={editName} onChange={(e) => setEditName(e.target.value)} />
              </Field>
              <Field label="Personality Instructions">
                <textarea className="gx-textarea" rows={4} value={editInstructions} onChange={(e) => setEditInstructions(e.target.value)} />
              </Field>
              <Field label="Restrictions">
                <textarea className="gx-textarea" rows={2} value={editRestrictions} onChange={(e) => setEditRestrictions(e.target.value)} />
              </Field>
              {notice && (
                <p className="gx-status-ok row">
                  <CheckCircle2 className="h-4 w-4" /> {notice}
                </p>
              )}
              {error && <p className="gx-status-err">{error}</p>}
              <div className="row wrap">
                <Button onClick={saveProject} disabled={saving || !editName.trim()}>
                  <Save className="h-4 w-4" /> {saving ? "Saving…" : "Save Changes"}
                </Button>
                <Button variant="default" onClick={toggleArchive}>
                  <Archive className="h-4 w-4" /> {project.status === "archived" ? "Unarchive" : "Archive"}
                </Button>
                <Button variant="ghost" onClick={deleteProject}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              </div>
            </div>
          </Panel>

          <Panel>
            <div className="stack">
              <h3 className="gx-panel-title">Project Summary & Tasks</h3>
              <div className="row wrap" style={{ gap: 10 }}>
                <Badge>Mode: {project.mode}</Badge>
                <Badge>Files: {fileList.length}</Badge>
                <Badge>Skills: {skillList.length}</Badge>
                <Badge>Agents: {agentList.length}</Badge>
              </div>
              <div className="row">
                <input
                  className="gx-input"
                  placeholder="Add a milestone or task title..."
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void createTask();
                  }}
                />
                <Button onClick={createTask}>
                  <Plus className="h-4 w-4" /> Add Task
                </Button>
              </div>
              {tasks.length === 0 ? (
                <p className="muted">No tasks yet. Add milestones to track steps across Absorb, Brainstorm, and Forge.</p>
              ) : (
                <div className="stack">
                  {tasks.map((t) => (
                    <div key={t.id} className="gx-card" style={{ padding: "10px 12px" }}>
                      <div className="row">
                        <strong style={{ fontSize: "0.9rem" }}>{t.title}</strong>
                        <span className="spacer" />
                        <span className="muted" style={{ fontSize: "0.75rem" }}>
                          {new Date(t.created_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </Shell>
  );
}
