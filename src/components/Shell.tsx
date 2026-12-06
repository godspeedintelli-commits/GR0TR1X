"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  Settings,
  BookOpen,
  BrainCircuit,
  Compass,
  FlaskConical,
  FolderOpen,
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
import { api, signOut } from "@/lib/client";
import { useAppearance } from "@/lib/theme";
import { useSidebar } from "@/lib/sidebar";
import { MOTION_EASE, MOTION_SPRING, useReducedMotion } from "@/lib/motion";
import { LatticeLoader, SwarmCursor } from "@/components/reactbits";
import CommandPalette from "@/components/CommandPalette";
import type { NotebookRecord } from "@/lib/types";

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
  { href: "/workspaces", label: "Workspaces", icon: <FolderOpen size={17} />, group: "Workspaces", hint: "Create & manage spaces" },
  { href: "/genesis", label: "Genesis", icon: <Home size={17} />, group: "Environments", hint: "Graphs, stats & Shared Brain" },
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
  subtitle,
  topbarCenter,
  topbarActions,
  onOpenPalette,
}: {
  children: ReactNode;
  env: string;
  title?: string;
  subtitle?: string;
  topbarCenter?: ReactNode;
  topbarActions?: ReactNode;
  onOpenPalette?: () => void;
}) {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [open, setOpen] = useState(false);
  const [openMode, setOpenMode] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shellNotebooks, setShellNotebooks] = useState<NotebookRecord[]>([]);
  const { collapsed, toggle } = useSidebar();
  const reduced = useReducedMotion();
  // Appearance has one source of truth: Settings writes it, the hook applies it
  // to <html> for every module. No workspace-level theme control exists.
  const { adoptFromAccount } = useAppearance();
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch("/api/auth", { cache: "no-store", signal: controller.signal });
      const data = await response.json();
      if (data?.user) {
        setUser(data.user as SessionUser);
        setOpenMode(Boolean(data.openMode));
        adoptFromAccount(data.preferences?.theme, data.preferences?.reducedMotion);
      }
      if (!onOpenPalette) {
        api<{ notebooks: NotebookRecord[] }>("notebooks", { action: "list" })
          .then((res) => setShellNotebooks(res.notebooks ?? []))
          .catch(() => {});
      }
    } catch {
      /* keep the shell usable; individual panels surface request errors */
    } finally {
      window.clearTimeout(timer);
      setReady(true);
    }
  }, [adoptFromAccount, onOpenPalette]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (onOpenPalette) {
          onOpenPalette();
        } else {
          setPaletteOpen((v) => !v);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenPalette]);

  const groups = [...new Set(NAV.map((item) => item.group))];
  const isGuest = user?.email?.endsWith("@local.test") ?? false;
  const showAccountActions = !openMode;

  return (
    <div className="gx-shell" data-env={env}>
      <SwarmCursor />
      <a className="gx-skip" href="#gx-main">
        Skip to content
      </a>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="gx-overlay"
            onClick={() => setOpen(false)}
          />
        )}
      </AnimatePresence>
      <aside id="gx-sidebar" className={`gx-sidebar ${open ? "gx-sidebar-open" : ""}`} data-collapsed={collapsed ? "true" : "false"}>
        <div className="gx-brand">
          <Link href="/" className="gx-brand-link" aria-label="gr0tr1x home">
            <motion.span
              whileHover={reduced ? undefined : { rotate: 18, scale: 1.06 }}
              transition={MOTION_SPRING.snappy}
              className="gx-brand-mark"
            >
              ✳
            </motion.span>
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
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : item.href === "/agents"
                      ? pathname === "/agents"
                      : pathname.startsWith(item.href);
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
                    {active && (
                      <motion.span
                        layoutId="gx-sidebar-active-pill"
                        transition={reduced ? { duration: 0 } : MOTION_SPRING.snappy}
                        className="gx-nav-active-bg"
                        aria-hidden="true"
                      />
                    )}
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
            {topbarCenter ? (
              topbarCenter
            ) : (
              <>
                <span className="gx-env-tag">
                  <Sparkles size={13} />
                  {title ?? env}
                </span>
                {subtitle && (
                  <span className="muted hidden md:inline" style={{ fontSize: "0.78rem" }}>
                    {subtitle}
                  </span>
                )}
              </>
            )}
          </div>
          <div className="gx-topbar-right">
            {topbarActions}
            <Link href="/workspaces" className="gx-icon-btn" title="Open Workspace Manager">
              <FolderOpen size={15} />
              <span className="gx-icon-label">Workspaces</span>
            </Link>
            <button
              type="button"
              className="gx-icon-btn"
              title="Command Palette (Ctrl+K)"
              onClick={() => (onOpenPalette ? onOpenPalette() : setPaletteOpen(true))}
            >
              <span className="gx-cmdk-kbd">Ctrl K</span>
            </button>
            <Link href="/agents" className="gx-icon-btn" title="Open 3D Agent Universe">
              <Wand2 size={15} />
              <span className="gx-icon-label">Agents</span>
            </Link>
            <Link href="/settings#appearance" className="gx-icon-btn" title="Appearance is managed in Settings">
              <Settings size={16} />
              <span className="gx-icon-label">Settings</span>
            </Link>
          </div>
        </header>
        <main id="gx-main" className="gx-content">
          {ready ? (
            <motion.div
              key={pathname}
              initial={reduced ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduced ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.editorial }}
            >
              {children}
            </motion.div>
          ) : (
            <div className="gx-boot">
              <LatticeLoader label="Opening your workspace…" />
            </div>
          )}
        </main>
      </div>
      {!onOpenPalette && (
        <CommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          notebooks={shellNotebooks}
        />
      )}
    </div>
  );
}
