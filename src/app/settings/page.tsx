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
import { Badge, Button, Field, Note, Panel, Slider, Toggle } from "@/components/ui";
import { api, download, formatDate, signOut } from "@/lib/client";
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
    const user = (await import("@/lib/auth")).currentUser ?? (await import("@/lib/auth")).ensureGuestUser();
    if (!user) return;
    const res = await fetch("/api/gx?resource=providers&action=list", {
      credentials: "include",
    });
    const data = await res.json();
    setProviders(data);
  }

  const refreshProviders = useCallback(() => { void loadProviders().then(setProviders).catch((reason: Error) => setError(reason.message)); }, []);

  useEffect(() => {
    void loadProviders();
  }, []);

  function select(id: SectionId) { setSection(id); }

  const isGuest = profile?.email.endsWith("@local.test") ?? false;

  async function savePrefs(next: Partial<Prefs>) {
    // Save preferences
  }

  function flash(message: string) { setSaved(message); window.setTimeout(() => setSaved(""), 2400); }

  async function saveProfile() {
    // Save profile
  }

  async function exportAll() {
    // Export all data
  }

  async function purge() {
    // Purge data
  }

  const providerCount = providers?.providers.length ?? 0;
  const connectedCount = providers?.providers.filter((entry) => entry.enabled && entry.hasKey && entry.status === "ready").length ?? 0;

  return (
    <Shell env="genesis" title="Settings">
      <div className="p-4 md:p-8">
        <nav className="mb-6">
          {SECTIONS.map((section) => (
            <Link
              key={section.id}
              href={`/#${section.id}`}
              className={`
                block px-4 py-2 rounded-md text-sm font-medium transition-colors
                ${section.id === section ? "bg-primary/10 text-primary border-primary/20" : "text-muted-foreground hover:text-primary hover:bg-primary/5"}
              `}
            >
              {section.label}
            </Link>
          ))}
        </nav>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <h2 className="font-semibold mb-3">General & Appearance</h2>
            <div>
              <label className="block mb-2">
                <input type="radio" name="theme" value="light" checked={theme === "light"} onChange={() => setTheme("light")} />
                Light
              </label>
              <label className="block mb-2">
                <input type="radio" name="theme" value="dark" checked={theme === "dark"} onChange={() => setTheme("dark")} />
                Dark
              </label>
            </div>
            <div>
              <label className="block mb-2">
                <input type="radio" name="motion" value="full" checked={motion === "full"} onChange={() => setMotion("full")} />
                Full
              </label>
              <label className="block mb-2">
                <input type="radio" name="motion" value="reduced" checked={motion === "reduced"} onChange={() => setMotion("reduced")} />
                Reduced
              </label>
            </div>
          </div>

          <div>
            <h2 className="font-semibold mb-3">AI Providers</h2>
            <p className="text-sm muted-foreground">
              Connect Groq, OpenRouter, NVIDIA NIM or any compatible endpoint.
            </p>
          </div>

          <div>
            <h2 className="font-semibold mb-3">Model Preferences</h2>
            <p className="text-sm muted-foreground">
              Choose which model answers each kind of request.
            </p>
          </div>

          <div>
            <h2 className="font-semibold mb-3">Learning Preferences</h2>
            <p className="text-sm muted-foreground">
              How tutors teach across Absorb, Brainstorm and Forge.
            </p>
          </div>

          <div>
            <h2 className="font-semibold mb-3">Memory & Privacy</h2>
            <p className="text-sm muted-foreground">
              What gr0tr1x remembers, and how to inspect it.
            </p>
          </div>

          <div>
            <h2 className="font-semibold mb-3">Plan & Access</h2>
            <p className="text-sm muted-foreground">
              Premium surfaces and testing access.
            </p>
          </div>

          <div>
            <h2 className="font-semibold mb-3">Data & Storage</h2>
            <p className="text-sm muted-foreground">
              Export, backup and deletion.
            </p>
          </div>
        </div>
      </div>
    </Shell>
  );
}