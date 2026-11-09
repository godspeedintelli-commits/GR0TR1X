import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Server-side encryption for provider API keys at rest.
 *
 * Key material priority:
 *   1. APP_ENCRYPTION_KEY (hex 32 bytes, or any string of 8+ chars, SHA-256 derived)
 *   2. .gr0tr1x/master.key, created on first boot and gitignored
 *   3. an ephemeral in-memory key (keys then will not survive a restart — surfaced in Settings)
 *
 * Raw keys never leave this module: the API returns a masked hint only.
 */

const PREFIX = "gxt1";
export type KeyStorage = "environment" | "file" | "ephemeral";
type Material = { key: Buffer; storage: KeyStorage; warning: string };

let cached: Material | null = null;
const KEY_FILE = join(process.cwd(), ".gr0tr1x", "master.key");

function fromEnvironment(): Buffer | null {
  const raw = process.env.APP_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, "hex");
  if (raw.length >= 8) return createHash("sha256").update(raw).digest();
  return null;
}

function fromFile(): Buffer | null {
  try {
    if (existsSync(KEY_FILE)) {
      const raw = readFileSync(KEY_FILE, "utf8").trim();
      if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, "hex");
    }
    const key = randomBytes(32);
    mkdirSync(dirname(KEY_FILE), { recursive: true, mode: 0o700 });
    writeFileSync(KEY_FILE, key.toString("hex"), { mode: 0o600 });
    try { chmodSync(KEY_FILE, 0o600); } catch { /* platform may not support chmod */ }
    return key;
  } catch {
    return null;
  }
}

export function keyMaterial(): Material {
  if (cached) return cached;
  const env = fromEnvironment();
  if (env) { cached = { key: env, storage: "environment", warning: "" }; return cached; }
  const file = fromFile();
  if (file) { cached = { key: file, storage: "file", warning: "" }; return cached; }
  cached = {
    key: randomBytes(32),
    storage: "ephemeral",
    warning: "No writable key store was found, so provider keys are encrypted with a temporary key and will need to be re-entered after a restart. Set APP_ENCRYPTION_KEY to fix this.",
  };
  return cached;
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyMaterial().key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [PREFIX, iv.toString("base64"), cipher.getAuthTag().toString("base64"), encrypted.toString("base64")].join(":");
}

export function decryptSecret(stored: string | null | undefined): string | null {
  if (!stored) return null;
  try {
    const [prefix, iv, tag, data] = stored.split(":");
    if (prefix !== PREFIX || !iv || !tag || !data) return null;
    const decipher = createDecipheriv("aes-256-gcm", keyMaterial().key, Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    // Wrong key material (e.g. ephemeral key after restart) — never throw raw crypto details.
    return null;
  }
}

export function maskKey(plaintext: string): string {
  const tail = plaintext.replace(/\s/g, "").slice(-4);
  return tail ? `••••${tail}` : "••••";
}

/** Removes any known secret material from text destined for logs or the client. */
export function redact(text: string, secrets: (string | null | undefined)[]): string {
  let out = String(text ?? "");
  for (const secret of secrets) {
    const clean = secret?.trim();
    if (clean && clean.length > 3) out = out.split(clean).join("[redacted]");
  }
  return out.replace(/(authorization['"]?\s*[:=]\s*bearer\s+)[^\s"']+/gi, "$1[redacted]").slice(0, 600);
}
