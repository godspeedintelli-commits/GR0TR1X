"use client";

import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Dialog as RadixDialog, Tabs as RadixTabs, Tooltip as RadixTooltip } from "radix-ui";
import { CheckCircle2, Circle, LoaderCircle, X } from "lucide-react";
import { cn, MOTION_EASE, MOTION_SPRING, useReducedMotion } from "@/lib/motion";

export type AnimatedTabItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  badge?: ReactNode;
};

export function AnimatedTabs({
  tabs,
  value,
  onChange,
  layoutId = "gx-tab-pill",
  className,
  compact = false,
  ariaLabel = "Section tabs",
}: {
  tabs: AnimatedTabItem[];
  value: string;
  onChange: (value: string) => void;
  layoutId?: string;
  className?: string;
  compact?: boolean;
  ariaLabel?: string;
}) {
  const reduced = useReducedMotion();

  return (
    <RadixTabs.Root value={value} onValueChange={onChange} className={cn("gx-anim-tabs", className)}>
      <RadixTabs.List
        aria-label={ariaLabel}
        className={cn(
          "relative inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-1",
          compact && "p-0.5 rounded-lg",
        )}
      >
        {tabs.map((tab) => {
          const active = tab.id === value;
          return (
            <RadixTabs.Trigger
              key={tab.id}
              value={tab.id}
              className={cn(
                "relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
                compact && "px-2.5 py-1 text-[11px]",
                active ? "text-[var(--accent)]" : "text-[var(--muted)] hover:text-[var(--text-soft)]",
              )}
            >
              {active && (
                <motion.span
                  layoutId={layoutId}
                  transition={reduced ? { duration: 0 } : MOTION_SPRING.snappy}
                  className="absolute inset-0 -z-10 rounded-lg border border-[var(--line)] bg-[var(--surface)] shadow-sm"
                />
              )}
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge}
            </RadixTabs.Trigger>
          );
        })}
      </RadixTabs.List>
    </RadixTabs.Root>
  );
}

export function AnimatedModal({
  open,
  onOpenChange,
  title,
  description,
  children,
  maxWidth = "max-w-xl",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  maxWidth?: string;
}) {
  const reduced = useReducedMotion();

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <RadixDialog.Portal forceMount>
            <RadixDialog.Overlay asChild>
              <motion.div
                initial={reduced ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0 }}
                transition={{ duration: reduced ? 0 : 0.18 }}
                className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]"
              />
            </RadixDialog.Overlay>
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <RadixDialog.Content asChild>
                <motion.div
                  initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6 }}
                  transition={reduced ? { duration: 0 } : { duration: 0.22, ease: MOTION_EASE.snappy }}
                  className={cn(
                    "w-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 text-[var(--text)] shadow-[var(--shadow-lg)] outline-none",
                    maxWidth,
                  )}
                >
                  <div className="mb-4 flex items-start justify-between gap-4">
                    <div>
                      <RadixDialog.Title className="font-[family-name:var(--serif)] text-xl font-normal tracking-tight text-[var(--text)]">
                        {title}
                      </RadixDialog.Title>
                      {description && (
                        <RadixDialog.Description className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                          {description}
                        </RadixDialog.Description>
                      )}
                    </div>
                    <RadixDialog.Close
                      aria-label="Close modal"
                      className="rounded-lg border border-transparent p-1.5 text-[var(--muted)] transition-colors hover:border-[var(--line)] hover:text-[var(--text)]"
                    >
                      <X size={16} />
                    </RadixDialog.Close>
                  </div>
                  {children}
                </motion.div>
              </RadixDialog.Content>
            </div>
          </RadixDialog.Portal>
        )}
      </AnimatePresence>
    </RadixDialog.Root>
  );
}

export type MultiStepItem = {
  id: string;
  label: string;
  detail?: string;
  status: "pending" | "active" | "done" | "warn" | "error";
};

/**
 * Aceternity-inspired Multi-Step Loader driven by real execution phases,
 * never fake timers.
 */
export function MultiStepLoader({
  steps,
  title = "Specialist pipeline",
  subtitle,
  className,
}: {
  steps: MultiStepItem[];
  title?: string;
  subtitle?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();

  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-4 shadow-sm",
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[1.2px] text-[var(--accent)]">{title}</div>
          {subtitle && <p className="mt-0.5 text-[11px] text-[var(--muted)]">{subtitle}</p>}
        </div>
      </div>
      <ol className="flex flex-col gap-2">
        {steps.map((step, index) => {
          const isDone = step.status === "done";
          const isActive = step.status === "active";
          const isWarn = step.status === "warn";
          const isError = step.status === "error";
          return (
            <motion.li
              key={step.id}
              initial={reduced ? false : { opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={reduced ? { duration: 0 } : { delay: index * 0.04, duration: 0.22 }}
              className={cn(
                "flex items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors",
                isActive && "border-[var(--accent)] bg-[var(--accent-soft)]",
                isDone && "border-[color-mix(in_srgb,var(--good)_30%,var(--line))] bg-[var(--surface)]",
                isWarn && "border-[color-mix(in_srgb,var(--warn)_40%,var(--line))] bg-[var(--warn-soft)]",
                isError && "border-[color-mix(in_srgb,var(--bad)_40%,var(--line))] bg-[var(--bad-soft)]",
                step.status === "pending" && "border-[var(--line-soft)] bg-[var(--surface)] opacity-60",
              )}
            >
              <span className="mt-0.5 flex-shrink-0">
                {isDone ? (
                  <CheckCircle2 size={15} className="text-[var(--good)]" />
                ) : isActive ? (
                  <LoaderCircle size={15} className="gx-spin text-[var(--accent)]" />
                ) : (
                  <Circle size={15} className={isError ? "text-[var(--bad)]" : isWarn ? "text-[var(--warn)]" : "text-[var(--muted)]"} />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text)]">{step.label}</span>
                  <span className="font-[family-name:var(--mono)] text-[10px] tabular-nums text-[var(--muted)]">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>
                {step.detail && <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">{step.detail}</p>}
              </div>
            </motion.li>
          );
        })}
      </ol>
    </div>
  );
}

export function HintTooltip({ content, children }: { content: string; children: ReactNode }) {
  return (
    <RadixTooltip.Provider delayDuration={250}>
      <RadixTooltip.Root>
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
        <RadixTooltip.Portal>
          <RadixTooltip.Content
            sideOffset={6}
            className="z-50 max-w-xs rounded-lg border border-[var(--line)] bg-[var(--sidebar)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--sidebar-text)] shadow-md"
          >
            {content}
            <RadixTooltip.Arrow className="fill-[var(--sidebar)]" />
          </RadixTooltip.Content>
        </RadixTooltip.Portal>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  );
}
