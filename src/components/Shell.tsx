"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Settings,
  BookOpen,
  BrainCircuit,
  Compass,
  FlaskConical,
  Gauge,
  GitBranch,
  Home,
  LogIn,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Repeat,
  ShieldCheck,
  Sliders,
  Sparkles,
  Target,
  Telescope,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { signOut } from "@/lib/client";
import { useAppearance } from "@/lib/theme";
import { useSidebar } from "@/lib/sidebar";

export type SessionUser = { id: string; email: string; displayName: string; lens: string };
export type UserPreferences = {
  difficulty: number;
  depth: number;
  length: number;
  examples: number;
  visuals: boolean;
  socratic: boolean;
  practice: number;
  style: string;
  theme: string;
  reducedMotion: boolean;
};

type NavItem = { href: string; label: string; icon: ReactNode; group: string; hint?: string; premium?: boolean };

const NAV: NavItem[] = [
  { href: "/", label: "Genesis", icon: <Home size={17} />, group: "Environments", hint: "Your control room" },
  { href: "/absorb", label: "Absorb", icon: <BookOpen size={17} />, group: "Environments", hint: "Where you learn" },
  { href: "/brainstorm", label: "Brainstorm", icon: <BrainCircuit size={17} />, group: "Environments", hint: "Where you think" },
  { href: "/forge", label: "Forge", icon: <HammerIcon />, group: "Environments", hint: "Where you build" },
  { href: "/review", label: "Review", icon: <Repeat size={17} />, group: "Retention", hint: "Keep what you learned" },
  { href: "/assess", label: "Assessment Lab", icon: <Gauge size={17} />, group: "Retention", hint: "Test real ability" },
  { href: "/transfer", label: "Transfer Lab", icon: <GitBranch size={17} />, group: "Retention", hint: "Apply elsewhere" },
  { href: "/sim", label: "Simulation Studio", icon: <FlaskConical size={17} />, group: "Retention", hint: "Agents build & verify models", premium: true },
  { href: "/goals", label: "Goal Compiler", icon: <Target size={17} />, group: "Direction", hint: "Ambition to roadmap" },
  { href: "/missions", label: "Missions", icon: <Zap size={17} />, group: "Direction", hint: "Deliverables, not hours" },
  { href: "/vault", label: "Knowledge Vault", icon: <ShieldCheck size={17} />, group: "Memory", hint: "Your library" },
  { href: "/portfolio", label: "Capability Portfolio", icon: <Activity size={17} />, group: "Memory", hint: "Evidence of what you can do" },
  { href: "/agents/studio", label: "Agent Studio", icon: <Sliders size={17} />, group: "Memory", hint: "Configure your specialists", premium: true },
  { href: "/agents", label: "Agent Universe", icon: <Wand2 size={17} />, group: "Memory", hint: "Who is working for you", premium: true },
  { href: "/lenses", label: "Profession Lenses", icon: <Telescope size={17} />, group: "Memory", hint: "Tailor your environment" },
  { href: "/privacy", label: "Memory & Privacy", icon: <ShieldCheck size={17} />, group: "Memory", hint: "Inspect what it knows" },
  { href: "/settings", label: "Settings", icon: <Settings size={17} />, group: "Memory", hint: "Providers, models, appearance, data" },
];

function HammerIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.5 3.5 20 9l-2.5 2.5-2.5-2.5-3 3L9 9.5 12 6.5z" />
      <path d="M9.5 13.5 4 19l1 1 5.5-5.5" />
    </svg>
  );
}

export default function Shell({
  children,
  env,
  title,
}: {
  children: ReactNode;
  env: string;
  title?: string;
}) {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [open, setOpen] = useState(false);
  const [openMode, setOpenMode] = useState(true);
  const { collapsed, toggle } = useSidebar();
  // Appearance has one source of truth: Settings writes it, the hook applies it
  // to <html> for every module. No workspace-level theme control exists.
  const { adoptFromAccount } = useAppearance();
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/auth");
      const data = await response.json();
      if (data?.user) {
        setUser(data.user as SessionUser);
        setOpenMode(Boolean(data.openMode));
        // The account value is authoritative across devices; it is applied to
        // <html> so every environment switches together.
        adoptFromAccount(data.preferences?.theme, data.preferences?.reducedMotion);
      }
    } catch {
      /* keep the shell usable; individual panels surface request errors */
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    // Close the mobile drawer on navigation; the desktop rail keeps its state.
    setOpen(false);
  }, [pathname]);

  const groups = [...new Set(NAV.map((item) => item.group))];
  const isGuest = user?.email?.endsWith("@local.test") ?? false;
  // While sign-in is dormant, the sidebar never offers account screens or a sign-out.
  const showAccountActions = !openMode;

  return (
    <div className="gx-shell" data-env={env}>
      <a className="gx-skip" href="#gx-main">
        Skip to content
      </a>
      {open && <div className="gx-overlay" onClick={() => setOpen(false)} />}
      <aside id="gx-sidebar" className={`gx-sidebar ${open ? "gx-sidebar-open" : ""}`} data-collapsed={collapsed ? "true" : "false"}>
        <div className="gx-brand">
          <Link href="/" className="gx-brand-link" aria-label="gr0tr1x home">
            <span className="gx-brand-mark">✳</span>
            <span className="gx-brand-name">
              gr0tr1x<span>.</span>
            </span>
          </Link>
          <button
            type="button"
            className="gx-sidebar-toggle"
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-controls="gx-sidebar"
            aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
            title={collapsed ? "Expand navigation ([)" : "Collapse navigation ([)"}
          >
            <PanelLeftClose size={17} className="gx-toggle-collapse" />
            <PanelLeftOpen size={17} className="gx-toggle-expand" />
          </button>
          <button className="gx-sidebar-close" onClick={() => setOpen(false)} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>
        <nav className="gx-nav" aria-label="Primary">
          {groups.map((group) => (
            <div className="gx-nav-group" key={group}>
              <span className="gx-nav-group-label">{group}</span>
              {NAV.filter((item) => item.group === group).map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                const label = item.premium ? `${item.label} — premium surface, open while testing` : item.label;
                return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`gx-nav-item ${active ? "active" : ""}`}
                      aria-label={label}
                      aria-current={active ? "page" : undefined}
                      title={label}
                    >
                      <span className="gx-nav-icon">{item.icon}</span>
                      <span className="gx-nav-text">
                        <b>{item.label}</b>
                        {item.hint && <small>{item.hint}</small>}
                      </span>
                      {item.premium && <span className="gx-nav-pro" aria-hidden="true">PRO</span>}
                    </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="gx-sidebar-foot">
          <div className="gx-philosophy">
            <Compass size={15} />
            <p>Help people become capable, not dependent.</p>
          </div>
          <div className="gx-user">
            <div className="gx-avatar">{user?.displayName?.slice(0, 1).toUpperCase() ?? "G"}</div>
            <div className="gx-user-meta">
              <b>{user?.displayName ?? "Learner"}</b>
              <small>{isGuest ? "Guest workspace · saved on this device" : user?.email ?? ""}</small>
            </div>
            {showAccountActions ? (
              isGuest ? (
                <Link href="/login" title="Create your own account">
                  <LogIn size={16} />
                </Link>
              ) : (
                <button title="Sign out" onClick={() => void signOut()}>
                  <LogOut size={16} />
                </button>
              )
            ) : (
              <Link href="/settings" title="Settings" aria-label="Open settings">
                <Settings size={16} />
              </Link>
            )}
          </div>
        </div>
      </aside>

      <div className="gx-main">
        <header className="gx-topbar">
          <div className="gx-topbar-left">
            <button className="gx-menu" onClick={() => setOpen(true)} aria-label="Open navigation">
              <Menu size={20} />
            </button>
            <span className="gx-env-tag">
              <Sparkles size={13} />
              {title ?? env}
            </span>
          </div>
          <div className="gx-topbar-right">
            <Link href="/settings#appearance" className="gx-icon-btn" title="Appearance is managed in Settings">
              <Settings size={16} />
              <span className="gx-icon-label">Settings</span>
            </Link>
          </div>
        </header>
        <main id="gx-main" className="gx-content">
          {ready ? children : <div className="gx-boot">Opening your workspace…</div>}
        </main>
      </div>
    </div>
  );
}
