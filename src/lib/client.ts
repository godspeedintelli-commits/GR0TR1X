export type ApiOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  action?: string;
  id?: string;
  body?: unknown;
  query?: Record<string, string>;
};

export async function api<T>(resource: string, options: ApiOptions = {}): Promise<T> {
  const params = new URLSearchParams();
  params.set("resource", resource);
  if (options.action) params.set("action", options.action);
  if (options.id) params.set("id", options.id);
  if (options.query) for (const [key, value] of Object.entries(options.query)) params.set(key, value);

  const send = () => fetch(`/api/gx?${params.toString()}`, {
    method: options.method ?? "GET",
    headers: { "Content-Type": "application/json" },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  let response = await send();
  if (response.status === 401 && typeof window !== "undefined") {
    // Open mode provisions (or restores) this browser's workspace, then retries once.
    await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "guest" }) }).catch(() => null);
    response = await send();
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { error?: string }).error ?? "That request could not be completed.");
  return data as T;
}

export async function auth<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { error?: string }).error ?? "Authentication failed.");
  return data as T;
}

/**
 * Sign-in is dormant in open mode: "sign out" simply releases this browser's
 * guest session and returns to the workspace instead of a login screen.
 */
export async function signOut() {
  await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "logout" }),
  });
  window.location.href = "/";
}

export function formatDate(value: string | Date): string {
  return new Date(value).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

export function formatTime(value: string | Date): string {
  return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function relative(value: string | Date): string {
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(value);
}

export function download(filename: string, content: string, type = "application/json") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
