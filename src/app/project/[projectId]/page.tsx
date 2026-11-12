"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Shell from "@/components/Shell";
import { Panel } from "@/components/ui";
import { api } from "@/lib/client";

type Project = {
  id: string;
  name: string;
  mode: string;
  status: string;
  created_at: string;
  files: unknown[];
  skills: unknown[];
  agents: unknown[];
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
  created_at: string;
};

export default function ProjectPage() {
  const params = useParams();
  const projectId = String(params.projectId ?? "");
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadProject();
  }, []);

  const loadProject = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api<{ project: Project }>("projects", { action: "get", id: projectId });
      if (result.project) {
        setProject(result.project);
        await loadTasks(projectId);
      } else {
        setError("Project not found");
      }
    } catch {
      setError("Failed to load project.");
    } finally {
      setLoading(false);
    }
  };

  const loadTasks = async (id: string) => {
    try {
      const result = await api<{ tasks: Task[] }>("tasks", { action: "list", query: { projectId: id } });
      if (result.tasks) setTasks(result.tasks);
    } catch {
      // tasks endpoint may not exist yet
    }
  };

  const createTask = async () => {
    if (!project) return;
    try {
      const result = await api<{ task: Task }>("tasks", {
        action: "create",
        body: {
          projectId: project.id,
          title: "New Task",
          instructions: project.personality_instructions,
          personality_name: project.personality_name,
          personality_role: project.personality_role,
          personality_traits: project.personality_traits,
          personality_style: project.personality_style,
          personality_goals: project.personality_goals,
          personality_restrictions: project.personality_restrictions,
        },
      });
      if (result.task) {
        setTasks((prev) => [result.task, ...prev]);
      }
    } catch {
      // task creation may not be supported yet
    }
  };

  if (loading) {
    return (
      <Shell env="genesis" title="Loading...">
        <div className="min-h-screen bg-background p-8">
          <p className="text-sm text-muted-foreground">Loading project...</p>
        </div>
      </Shell>
    );
  }

  if (!project) {
    return (
      <div className="min-h-screen bg-background p-8">
        {error && <div className="mb-4 p-3 rounded bg-error/10 text-error border border-error/20">{error}</div>}
        <h2 className="font-semibold mb-4">Project Not Found</h2>
        <p>The project you requested could not be found.</p>
        <Link href="/" className="btn-primary" style={{ marginTop: "1rem" }}>
          ← Back to Workspaces
        </Link>
      </div>
    );
  }

  return (
    <Shell env="genesis" title={`Project: ${project.name}`}>
      <div className="min-h-screen bg-background p-4 md:p-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold">{project.name}</h1>
          <p className="text-sm text-muted-foreground">Mode: {project.mode}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <Panel>
            <h3 className="font-semibold mb-3">Overview</h3>
            <p><strong>Name:</strong> {project.name}</p>
            <p><strong>Mode:</strong> {project.mode}</p>
            <p><strong>Status:</strong> {project.status}</p>
            <p><strong>Created:</strong> {new Date(project.created_at).toLocaleDateString()}</p>
          </Panel>
          <Panel>
            <h3 className="font-semibold mb-3">Files & Knowledge</h3>
            <p>Files: {project.files.length}</p>
            <p>Skills: {project.skills.length}</p>
            <p>Agents: {project.agents.length}</p>
          </Panel>
        </div>

        <div>
          <Panel>
            <h3 className="font-semibold mb-3">Tasks</h3>
            {tasks.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tasks yet.</p>
            ) : (
              <div>
                {tasks.map((t) => (
                  <div key={t.id} className="p-2 rounded bg-muted mb-2">
                    <span className="font-medium">{t.title}</span>
                    <span className="text-xs text-muted-foreground ml-auto">{new Date(t.created_at).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 flex gap-2">
              <button onClick={createTask} disabled={loading} className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50">
                New Task
              </button>
            </div>
          </Panel>
        </div>
      </div>
    </Shell>
  );
}
