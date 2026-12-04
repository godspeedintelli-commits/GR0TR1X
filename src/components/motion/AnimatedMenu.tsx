"use client";

import { useState, type ReactNode } from "react";
import { DropdownMenu, Select } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown } from "lucide-react";
import { cn, MOTION_EASE, MOTION_TOKENS, useReducedMotion } from "@/lib/motion";

export type SelectOption = {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
};

export function AnimatedDropdown({
  open: controlledOpen,
  onOpenChange,
  children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.Root open={controlledOpen} onOpenChange={onOpenChange}>
      {children}
    </DropdownMenu.Root>
  );
}

export function AnimatedDropdownTrigger({
  children,
  className = "",
  asChild = true,
}: {
  children: ReactNode;
  className?: string;
  asChild?: boolean;
}) {
  return (
    <DropdownMenu.Trigger asChild={asChild} className={className || undefined}>
      {children}
    </DropdownMenu.Trigger>
  );
}

export function AnimatedDropdownContent({
  children,
  align = "end",
  sideOffset = 6,
  className = "",
  style,
}: {
  children: ReactNode;
  align?: "start" | "center" | "end";
  sideOffset?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const reduced = useReducedMotion();
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content align={align} sideOffset={sideOffset} asChild collisionPadding={12}>
        <motion.div
          initial={
            reduced
              ? { opacity: 1 }
              : { opacity: 0, y: MOTION_TOKENS.menu.enterY, scale: MOTION_TOKENS.menu.enterScale }
          }
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.97 }}
          transition={{ duration: reduced ? 0 : MOTION_TOKENS.menu.duration, ease: MOTION_EASE.snappy }}
          className={cn("gx-menu-content", className)}
          style={style}
        >
          {children}
        </motion.div>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  );
}

export function AnimatedDropdownLabel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <DropdownMenu.Label className={cn("gx-menu-label", className)}>{children}</DropdownMenu.Label>;
}

export function AnimatedDropdownSeparator() {
  return <DropdownMenu.Separator className="gx-menu-sep" />;
}

export function AnimatedDropdownGroup({ children }: { children: ReactNode }) {
  return <DropdownMenu.Group>{children}</DropdownMenu.Group>;
}

export function AnimatedDropdownItem({
  children,
  onSelect,
  disabled,
  destructive,
  icon,
  shortcut,
  className = "",
}: {
  children: ReactNode;
  onSelect?: () => void;
  disabled?: boolean;
  destructive?: boolean;
  icon?: ReactNode;
  shortcut?: string;
  className?: string;
}) {
  return (
    <DropdownMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn("gx-menu-item", destructive && "gx-menu-item-danger", className)}
    >
      {icon && <span className="shrink-0 opacity-85">{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
      {shortcut && <span className="gx-cmdk-kbd ml-auto">{shortcut}</span>}
    </DropdownMenu.Item>
  );
}

/**
 * Accessible Radix Select with Motion entrance/exit physics and obsidian styling.
 * Safely normalizes empty-string sentinel values internally so callers can pass `""` options.
 */
const EMPTY_SENTINEL = "__gx_empty__";

export function AnimatedSelect({
  value,
  onValueChange,
  options,
  placeholder = "Select…",
  size = "md",
  ariaLabel,
  disabled,
  className = "",
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  size?: "sm" | "md";
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();

  const encode = (v: string) => (v === "" ? EMPTY_SENTINEL : v);
  const decode = (v: string) => (v === EMPTY_SENTINEL ? "" : v);
  const encodedValue = encode(value);
  const selected = options.find((o) => o.value === value);

  return (
    <Select.Root
      open={open}
      onOpenChange={setOpen}
      value={encodedValue}
      onValueChange={(next) => onValueChange(decode(next))}
      disabled={disabled}
    >
      <Select.Trigger
        aria-label={ariaLabel}
        className={cn("gx-select-trigger", size === "sm" && "gx-select-trigger-sm", className)}
      >
        <Select.Value placeholder={placeholder}>
          <span className="truncate">{selected?.label ?? placeholder}</span>
        </Select.Value>
        <Select.Icon className="gx-select-chevron shrink-0">
          <ChevronDown size={14} />
        </Select.Icon>
      </Select.Trigger>

      <AnimatePresence>
        {open && (
          <Select.Portal forceMount>
            <Select.Content
              position="popper"
              sideOffset={6}
              collisionPadding={12}
              asChild
            >
              <motion.div
                initial={
                  reduced
                    ? { opacity: 1 }
                    : { opacity: 0, y: MOTION_TOKENS.menu.enterY, scale: MOTION_TOKENS.menu.enterScale }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.97 }}
                transition={{ duration: reduced ? 0 : MOTION_TOKENS.menu.duration, ease: MOTION_EASE.snappy }}
                className="gx-select-content"
                style={{ minWidth: "var(--radix-select-trigger-width)" }}
              >
                <Select.Viewport>
                  {options.map((option) => (
                    <Select.Item
                      key={encode(option.value)}
                      value={encode(option.value)}
                      disabled={option.disabled}
                      className="gx-select-item"
                    >
                      <Select.ItemIndicator className="gx-select-item-check">
                        <Check size={13} />
                      </Select.ItemIndicator>
                      <div className="flex flex-col min-w-0">
                        <Select.ItemText>{option.label}</Select.ItemText>
                        {option.description && (
                          <span className="text-[11px] text-[var(--muted)] leading-tight mt-0.5">
                            {option.description}
                          </span>
                        )}
                      </div>
                    </Select.Item>
                  ))}
                </Select.Viewport>
              </motion.div>
            </Select.Content>
          </Select.Portal>
        )}
      </AnimatePresence>
    </Select.Root>
  );
}
