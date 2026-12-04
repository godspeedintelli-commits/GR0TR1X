"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Switch as RadixSwitch } from "radix-ui";
import { LoaderCircle } from "lucide-react";
import { MagneticWrap } from "@/components/reactbits";
import { MOTION_EASE, MOTION_SPRING, useReducedMotion } from "@/lib/motion";

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`gx-panel ${className}`}>
      {(title || action) && (
        <header className="gx-panel-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className="gx-panel-body">{children}</div>
    </section>
  );
}

export function Button({
  children,
  onClick,
  variant = "default",
  disabled,
  type = "button",
  title,
  className = "",
  magnetic = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "default" | "primary" | "ghost" | "danger";
  disabled?: boolean;
  type?: "button" | "submit";
  title?: string;
  className?: string;
  magnetic?: boolean;
}) {
  const reduced = useReducedMotion();
  const btn = (
    <motion.button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      whileTap={reduced || disabled ? undefined : { scale: 0.98 }}
      transition={{ duration: 0.12 }}
      className={`gx-btn gx-btn-${variant} ${className}`}
    >
      {children}
    </motion.button>
  );

  if (magnetic || variant === "primary") {
    return (
      <MagneticWrap disabled={disabled} className={className.includes("gx-btn-block") ? "w-full" : ""}>
        {btn}
      </MagneticWrap>
    );
  }
  return btn;
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="gx-field">
      <span className="gx-field-label">{label}</span>
      {children}
      {hint && <span className="gx-field-hint">{hint}</span>}
    </label>
  );
}

export function Slider({
  label,
  value,
  min = 1,
  max = 5,
  step = 1,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  return (
    <div className="gx-slider">
      <div className="gx-slider-top">
        <span>{label}</span>
        <b className="tabular-nums">{format ? format(value) : value}</b>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label={label}
      />
    </div>
  );
}

export function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const reduced = useReducedMotion();

  return (
    <RadixSwitch.Root
      checked={checked}
      onCheckedChange={onChange}
      aria-label={label}
      className={`gx-toggle ${checked ? "on" : ""}`}
    >
      <span className="gx-toggle-track">
        <RadixSwitch.Thumb asChild>
          <motion.span
            layout
            transition={reduced ? { duration: 0 } : MOTION_SPRING.snappy}
            className="gx-toggle-thumb"
          />
        </RadixSwitch.Thumb>
      </span>
      <span className="gx-toggle-text">
        <b>{label}</b>
        {description && <small>{description}</small>}
      </span>
    </RadixSwitch.Root>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: MOTION_EASE.editorial }}
      className="gx-empty"
    >
      <div className="gx-empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </motion.div>
  );
}

export function Meter({ value, label }: { value: number; label?: string }) {
  const pct = Math.max(0, Math.min(1, value));
  const reduced = useReducedMotion();
  return (
    <div className="gx-meter" title={label}>
      <motion.span
        initial={reduced ? false : { width: 0 }}
        animate={{ width: `${pct * 100}%` }}
        transition={reduced ? { duration: 0 } : { duration: 0.55, ease: MOTION_EASE.editorial }}
      />
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "good" | "warn" | "bad" | "accent";
}) {
  return <span className={`gx-badge gx-badge-${tone}`}>{children}</span>;
}

export function Spinner({ label = "Working" }: { label?: string }) {
  return (
    <div className="gx-spinner">
      <LoaderCircle size={16} className="gx-spin" />
      {label}
    </div>
  );
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" | "good" }) {
  return <div className={`gx-note gx-note-${tone}`}>{children}</div>;
}

export function KeyValue({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="gx-kv">
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
