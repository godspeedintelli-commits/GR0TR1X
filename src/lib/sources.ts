import { lookup } from "node:dns/promises";
import JSZip from "jszip";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  absorbSessions,
  brainstormSessions,
  forgeProjects,
  generatedSimulations,
  notebookSources,
  storySessions,
  vaultItems,
} from "@/db/schema";
import { allowPrivateHosts } from "@/lib/providers";
import { getMode } from "@/lib/modes";
import type {
  MemoryKind,
  NotebookSourceRecord,
  SessionSummaryProvenance,
  SourceChunk,
  SourceExtractionStatus,
} from "@/lib/types";

const MAX_EXTRACTED_CHARS = 120_000;
const CHUNK_SIZE = 720;

const PRIVATE_V4 = [
  /^0\./,
  /^10\./,
  /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./,
  /^127\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.0\.0\./,
  /^192\.0\.2\./,
  /^192\.168\./,
  /^198\.1[89]\./,
  /^198\.51\.100\./,
  /^203\.0\.113\./,
  /^240\./,
];

function isPrivateIp(address: string): boolean {
  const ip = address.trim();
  if (!ip) return false;
  if (ip.includes(":")) {
    const lower = ip.toLowerCase().replace(/^\[|\]$/g, "");
    if (lower === "::" || lower === "::1" || lower.startsWith("fe80") || lower.startsWith("fc") || lower.startsWith("fd")) {
      return true;
    }
    const mapped = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return isPrivateIp(mapped[1]);
    return false;
  }
  return PRIVATE_V4.some((re) => re.test(ip));
}

export async function validatePublicSourceUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Enter a valid public URL starting with https:// or http://.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Only http:// and https:// public URLs are supported.");
  }
  if (url.username || url.password) {
    throw new Error("Do not include embedded credentials in source URLs.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!allowPrivateHosts()) {
    if (/^(localhost|.*\.(local|internal|localdomain)|metadata\.google|nvidia\.local)$/i.test(host)) {
      throw new Error("Private, local, and metadata hosts are blocked for URL ingestion.");
    }
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      if (isPrivateIp(host)) throw new Error("Private IP addresses are blocked for URL ingestion.");
    } else {
      try {
        const answers = await lookup(host, { all: true });
        if (answers.some((a) => isPrivateIp(a.address))) {
          throw new Error("That hostname resolves to a private network address, which is blocked.");
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes("blocked")) throw err;
      }
    }
  }
  return url;
}

export function chunkText(
  rawText: string,
  options: { prefix?: string; locationPrefix?: string; pageTexts?: { label: string; text: string }[] } = {},
): { content: string; chunks: SourceChunk[] } {
  if (options.pageTexts?.length) {
    const chunks: SourceChunk[] = [];
    const joinedParts: string[] = [];
    let offset = 0;
    let index = 1;
    for (const page of options.pageTexts) {
      const clean = page.text.replace(/\r\n/g, "\n").trim();
      if (!clean) continue;
      const start = offset;
      if (joinedParts.length) offset += 2;
      joinedParts.push(`[${page.label}]\n${clean}`);
      offset += page.label.length + 3 + clean.length;
      if (clean.length <= CHUNK_SIZE) {
        chunks.push({
          id: `c${index++}`,
          label: page.label,
          location: page.label,
          excerpt: clean,
          startOffset: start,
          endOffset: offset,
        });
      } else {
        for (let pos = 0; pos < clean.length; pos += CHUNK_SIZE) {
          const slice = clean.slice(pos, pos + CHUNK_SIZE).trim();
          if (!slice) continue;
          chunks.push({
            id: `c${index++}`,
            label: `${page.label} · part ${Math.floor(pos / CHUNK_SIZE) + 1}`,
            location: page.label,
            excerpt: slice,
            startOffset: start + pos,
            endOffset: Math.min(offset, start + pos + slice.length),
          });
        }
      }
      if (joinedParts.join("\n\n").length >= MAX_EXTRACTED_CHARS) break;
    }
    return {
      content: joinedParts.join("\n\n").slice(0, MAX_EXTRACTED_CHARS),
      chunks: chunks.slice(0, 120),
    };
  }

  const normalized = rawText.replace(/\r\n/g, "\n").trim().slice(0, MAX_EXTRACTED_CHARS);
  if (!normalized) return { content: "", chunks: [] };

  const paragraphs = normalized.split(/\n{2,}/);
  const chunks: SourceChunk[] = [];
  let buffer = "";
  let bufferStart = 0;
  let cursor = 0;
  let index = 1;

  const flush = () => {
    const trimmed = buffer.trim();
    if (!trimmed) return;
    const end = bufferStart + buffer.length;
    const firstLine = trimmed.split("\n")[0]?.replace(/^#+\s*/, "").slice(0, 48) || `Section ${index}`;
    const lineStart = normalized.slice(0, bufferStart).split("\n").length;
    const lineEnd = normalized.slice(0, end).split("\n").length;
    const loc = options.locationPrefix
      ? `${options.locationPrefix} · Lines ${lineStart}–${lineEnd}`
      : `Lines ${lineStart}–${lineEnd}`;
    chunks.push({
      id: `c${index++}`,
      label: firstLine,
      location: loc,
      excerpt: trimmed,
      startOffset: bufferStart,
      endOffset: end,
    });
    buffer = "";
  };

  for (const para of paragraphs) {
    if (!para.trim()) {
      cursor += para.length + 2;
      continue;
    }
    if (!buffer) bufferStart = cursor;
    if (buffer.length + para.length + 2 > CHUNK_SIZE && buffer.length > 0) {
      flush();
      bufferStart = cursor;
    }
    if (para.length > CHUNK_SIZE) {
      if (buffer) flush();
      for (let i = 0; i < para.length; i += CHUNK_SIZE) {
        bufferStart = cursor + i;
        buffer = para.slice(i, i + CHUNK_SIZE);
        flush();
      }
    } else {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
    cursor += para.length + 2;
  }
  flush();

  return { content: normalized, chunks: chunks.slice(0, 120) };
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractXmlTextRuns(xml: string, tagName: string): string[] {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "g");
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    const clean = decodeXmlEntities(match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    if (clean) out.push(clean);
  }
  return out;
}

export async function extractFromBuffer(params: {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<{
  content: string;
  chunks: SourceChunk[];
  extractionStatus: SourceExtractionStatus;
  errorMessage: string;
  metadata: Record<string, unknown>;
}> {
  const { fileName, mimeType, buffer } = params;
  const lower = fileName.toLowerCase();
  const ext = lower.includes(".") ? lower.slice(lower.lastIndexOf(".") + 1) : "";
  const metadata: Record<string, unknown> = { sizeBytes: buffer.byteLength, ext, mimeType };

  const textExts = new Set([
    "txt",
    "md",
    "markdown",
    "csv",
    "tsv",
    "json",
    "js",
    "jsx",
    "ts",
    "tsx",
    "py",
    "go",
    "rs",
    "java",
    "c",
    "cpp",
    "h",
    "css",
    "html",
    "htm",
    "xml",
    "yaml",
    "yml",
    "sql",
    "log",
    "env",
  ]);

  if (textExts.has(ext) || mimeType.startsWith("text/") || mimeType === "application/json") {
    const raw = buffer.toString("utf8").replace(/\u0000/g, "");
    const { content, chunks } = chunkText(raw);
    if (!content) {
      return {
        content: "",
        chunks: [],
        extractionStatus: "failed",
        errorMessage: "The uploaded file was empty after reading text.",
        metadata,
      };
    }
    return { content, chunks, extractionStatus: "ready", errorMessage: "", metadata };
  }

  if (ext === "docx" || mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    try {
      const zip = await JSZip.loadAsync(buffer);
      const docXml = await zip.file("word/document.xml")?.async("string");
      if (!docXml) {
        return {
          content: "",
          chunks: [],
          extractionStatus: "failed",
          errorMessage: "This DOCX archive did not contain word/document.xml.",
          metadata,
        };
      }
      const paragraphs = extractXmlTextRuns(docXml, "w:p");
      const joined = paragraphs.join("\n\n");
      const { content, chunks } = chunkText(joined);
      if (!content) {
        return {
          content: "",
          chunks: [],
          extractionStatus: "failed",
          errorMessage: "No readable text paragraphs were found in this DOCX file.",
          metadata,
        };
      }
      return { content, chunks, extractionStatus: "ready", errorMessage: "", metadata: { ...metadata, paragraphs: paragraphs.length } };
    } catch (err) {
      return {
        content: "",
        chunks: [],
        extractionStatus: "failed",
        errorMessage: `DOCX extraction failed: ${err instanceof Error ? err.message : "invalid archive"}`,
        metadata,
      };
    }
  }

  if (ext === "pptx" || mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation") {
    try {
      const zip = await JSZip.loadAsync(buffer);
      const slidePaths = Object.keys(zip.files)
        .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
        .sort((a, b) => {
          const na = parseInt(a.match(/slide(\d+)/i)?.[1] ?? "0", 10);
          const nb = parseInt(b.match(/slide(\d+)/i)?.[1] ?? "0", 10);
          return na - nb;
        });
      if (!slidePaths.length) {
        return {
          content: "",
          chunks: [],
          extractionStatus: "failed",
          errorMessage: "No slides were found inside this PPTX archive.",
          metadata,
        };
      }
      const pages: { label: string; text: string }[] = [];
      for (const path of slidePaths) {
        const xml = await zip.file(path)?.async("string");
        if (!xml) continue;
        const runs = extractXmlTextRuns(xml, "a:t");
        const slideNum = path.match(/slide(\d+)/i)?.[1] ?? String(pages.length + 1);
        if (runs.length) {
          pages.push({ label: `Slide ${slideNum}`, text: runs.join(" ") });
        }
      }
      const { content, chunks } = chunkText("", { pageTexts: pages });
      if (!content) {
        return {
          content: "",
          chunks: [],
          extractionStatus: "failed",
          errorMessage: "Slides contained no extractable text runs.",
          metadata,
        };
      }
      return { content, chunks, extractionStatus: "ready", errorMessage: "", metadata: { ...metadata, slideCount: slidePaths.length } };
    } catch (err) {
      return {
        content: "",
        chunks: [],
        extractionStatus: "failed",
        errorMessage: `PPTX extraction failed: ${err instanceof Error ? err.message : "invalid archive"}`,
        metadata,
      };
    }
  }

  if (ext === "pdf" || mimeType === "application/pdf") {
    try {
      const { extractText } = await import("unpdf");
      const result = await extractText(new Uint8Array(buffer), { mergePages: false });
      const rawPages = Array.isArray(result.text) ? result.text : [String(result.text ?? "")];
      const pageTexts = rawPages
        .map((pageStr, i) => ({ label: `Page ${i + 1}`, text: String(pageStr ?? "").trim() }))
        .filter((p) => p.text.length > 0);
      if (!pageTexts.length) {
        return {
          content: "",
          chunks: [],
          extractionStatus: "unsupported",
          errorMessage:
            "PDF contained no extractable text layer (it may be a scanned image-only or encrypted PDF). Paste extracted text or OCR notes instead.",
          metadata: { ...metadata, totalPages: result.totalPages ?? rawPages.length },
        };
      }
      const { content, chunks } = chunkText("", { pageTexts });
      return {
        content,
        chunks,
        extractionStatus: "ready",
        errorMessage: "",
        metadata: { ...metadata, totalPages: result.totalPages ?? pageTexts.length },
      };
    } catch (err) {
      return {
        content: "",
        chunks: [],
        extractionStatus: "failed",
        errorMessage: `PDF extraction failed: ${err instanceof Error ? err.message : "unreadable PDF"}`,
        metadata,
      };
    }
  }

  if (mimeType.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) {
    return {
      content: "",
      chunks: [],
      extractionStatus: "unsupported",
      errorMessage:
        "Image file metadata recorded. Automatic OCR / image-to-text extraction is not active in this runtime — add a caption or description note alongside this source to ground AI answers.",
      metadata,
    };
  }

  if (mimeType.startsWith("audio/") || ["mp3", "wav", "m4a", "ogg", "webm"].includes(ext)) {
    return {
      content: "",
      chunks: [],
      extractionStatus: "unsupported",
      errorMessage:
        "Audio file metadata recorded. Automatic speech-to-text transcription is not active in this runtime — paste the transcript as text or note to ground AI answers.",
      metadata,
    };
  }

  return {
    content: "",
    chunks: [],
    extractionStatus: "unsupported",
    errorMessage: `Format ".${ext || mimeType}" is not supported for automatic text extraction.`,
    metadata,
  };
}

function extractYouTubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0];
    return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
  }
  if (host.endsWith("youtube.com")) {
    const v = url.searchParams.get("v");
    if (v && /^[A-Za-z0-9_-]{6,20}$/.test(v)) return v;
    const parts = url.pathname.split("/").filter(Boolean);
    if ((parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") && parts[1]) {
      return /^[A-Za-z0-9_-]{6,20}$/.test(parts[1]) ? parts[1] : null;
    }
  }
  return null;
}

function htmlToReadableText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = decodeXmlEntities((titleMatch?.[1] ?? "").replace(/\s+/g, " ").trim());
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<(h1|h2|h3|h4|p|li|tr|blockquote|pre|article|section|div)[^>]*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const lines = decodeXmlEntities(stripped)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => line.length > 0);
  return { title, text: lines.join("\n\n") };
}

export async function extractFromUrl(rawUrl: string): Promise<{
  kind: "url" | "youtube";
  displayName: string;
  content: string;
  chunks: SourceChunk[];
  extractionStatus: SourceExtractionStatus;
  errorMessage: string;
  metadata: Record<string, unknown>;
}> {
  const url = await validatePublicSourceUrl(rawUrl);
  const ytId = extractYouTubeId(url);

  if (ytId) {
    try {
      const watchRes = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}`, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; gr0tr1x/1.0)", "Accept-Language": "en-US,en;q=0.9" },
        signal: AbortSignal.timeout(12_000),
      });
      if (!watchRes.ok) {
        return {
          kind: "youtube",
          displayName: `YouTube · ${ytId}`,
          content: "",
          chunks: [],
          extractionStatus: "failed",
          errorMessage: `YouTube returned HTTP ${watchRes.status} while inspecting captions.`,
          metadata: { videoId: ytId, url: url.toString() },
        };
      }
      const html = await watchRes.text();
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const rawTitle = decodeXmlEntities((titleMatch?.[1] ?? "").replace(/\s*-\s*YouTube$/i, "").trim()) || `YouTube ${ytId}`;
      const captionMatch = html.match(/"captionTracks":\s*(\[[\s\S]*?\])\s*,\s*"audioTracks"/) ?? html.match(/"captionTracks":\s*(\[[\s\S]*?\])/);
      if (!captionMatch) {
        return {
          kind: "youtube",
          displayName: rawTitle,
          content: "",
          chunks: [],
          extractionStatus: "unsupported",
          errorMessage: "No public YouTube captions/transcript tracks were exposed for this video. Paste a transcript manually if needed.",
          metadata: { videoId: ytId, url: url.toString() },
        };
      }
      const tracks = JSON.parse(captionMatch[1]) as { baseUrl?: string; languageCode?: string }[];
      const track = tracks.find((t) => t.languageCode?.startsWith("en") && t.baseUrl) ?? tracks.find((t) => Boolean(t.baseUrl));
      if (!track?.baseUrl) {
        return {
          kind: "youtube",
          displayName: rawTitle,
          content: "",
          chunks: [],
          extractionStatus: "unsupported",
          errorMessage: "No caption URL was available on the video track.",
          metadata: { videoId: ytId, url: url.toString() },
        };
      }
      const capUrl = await validatePublicSourceUrl(track.baseUrl);
      const capRes = await fetch(capUrl.toString(), { signal: AbortSignal.timeout(12_000) });
      const capXml = await capRes.text();
      const segRe = /<text start="([^"]+)"[^>]*>([\s\S]*?)<\/text>/g;
      const segments: { label: string; text: string }[] = [];
      let m: RegExpExecArray | null;
      let bucketText: string[] = [];
      let bucketStart = "00:00";
      while ((m = segRe.exec(capXml)) !== null) {
        const secs = Math.floor(Number(m[1]) || 0);
        const mm = String(Math.floor(secs / 60)).padStart(2, "0");
        const ss = String(secs % 60).padStart(2, "0");
        const line = decodeXmlEntities(m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
        if (!line) continue;
        if (!bucketText.length) bucketStart = `${mm}:${ss}`;
        bucketText.push(line);
        if (bucketText.join(" ").length >= 420) {
          segments.push({ label: `Timestamp ${bucketStart}`, text: bucketText.join(" ") });
          bucketText = [];
        }
      }
      if (bucketText.length) segments.push({ label: `Timestamp ${bucketStart}`, text: bucketText.join(" ") });
      if (!segments.length) {
        return {
          kind: "youtube",
          displayName: rawTitle,
          content: "",
          chunks: [],
          extractionStatus: "unsupported",
          errorMessage: "Caption track was empty.",
          metadata: { videoId: ytId, url: url.toString() },
        };
      }
      const { content, chunks } = chunkText("", { pageTexts: segments });
      return {
        kind: "youtube",
        displayName: rawTitle,
        content,
        chunks,
        extractionStatus: "ready",
        errorMessage: "",
        metadata: { videoId: ytId, url: url.toString(), language: track.languageCode ?? "unknown" },
      };
    } catch (err) {
      return {
        kind: "youtube",
        displayName: `YouTube · ${ytId}`,
        content: "",
        chunks: [],
        extractionStatus: "failed",
        errorMessage: `Could not retrieve YouTube transcript: ${err instanceof Error ? err.message : "network error"}`,
        metadata: { videoId: ytId, url: url.toString() },
      };
    }
  }

  // Public web URL
  try {
    const res = await fetch(url.toString(), {
      headers: { "User-Agent": "gr0tr1x-source-fetcher/1.0", Accept: "text/html,text/plain,application/json,text/markdown" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      return {
        kind: "url",
        displayName: url.hostname,
        content: "",
        chunks: [],
        extractionStatus: "failed",
        errorMessage: `URL returned HTTP ${res.status} (${res.statusText || "request rejected"}).`,
        metadata: { url: url.toString(), status: res.status },
      };
    }
    const contentType = res.headers.get("content-type") ?? "";
    const raw = (await res.text()).slice(0, 800_000);
    if (contentType.includes("html")) {
      const { title, text } = htmlToReadableText(raw);
      const { content, chunks } = chunkText(text, { locationPrefix: url.hostname });
      if (!content) {
        return {
          kind: "url",
          displayName: title || url.hostname,
          content: "",
          chunks: [],
          extractionStatus: "unsupported",
          errorMessage: "Web page rendered no readable HTML text (it may require client-side JavaScript).",
          metadata: { url: url.toString(), contentType },
        };
      }
      return {
        kind: "url",
        displayName: title || url.hostname,
        content,
        chunks,
        extractionStatus: "ready",
        errorMessage: "",
        metadata: { url: url.toString(), contentType },
      };
    }
    if (contentType.includes("text") || contentType.includes("json") || contentType.includes("xml")) {
      const { content, chunks } = chunkText(raw, { locationPrefix: url.hostname });
      return {
        kind: "url",
        displayName: url.pathname.split("/").filter(Boolean).pop() || url.hostname,
        content,
        chunks,
        extractionStatus: content ? "ready" : "failed",
        errorMessage: content ? "" : "Fetched resource was empty.",
        metadata: { url: url.toString(), contentType },
      };
    }
    return {
      kind: "url",
      displayName: url.hostname,
      content: "",
      chunks: [],
      extractionStatus: "unsupported",
      errorMessage: `Unsupported remote content-type "${contentType || "unknown"}". Download and upload supported document files instead.`,
      metadata: { url: url.toString(), contentType },
    };
  } catch (err) {
    return {
      kind: "url",
      displayName: url.hostname,
      content: "",
      chunks: [],
      extractionStatus: "failed",
      errorMessage: `Failed to fetch URL: ${err instanceof Error ? err.message : "network error"}`,
      metadata: { url: url.toString() },
    };
  }
}

export async function buildSessionSummarySnapshot(
  userId: string,
  kind: MemoryKind | "story",
  id: string,
  previousVersion = 0,
): Promise<{
  displayName: string;
  content: string;
  chunks: SourceChunk[];
  provenance: SessionSummaryProvenance;
} | null> {
  const version = previousVersion + 1;
  const now = new Date().toISOString();

  if (kind === "absorb") {
    const [row] = await db.select().from(absorbSessions).where(and(eq(absorbSessions.id, id), eq(absorbSessions.userId, userId))).limit(1);
    if (!row) return null;
    const d = row.discovery;
    const summaryText = [
      `SESSION SUMMARY — Absorb (${row.mode === "intuitive" ? "Learn Intuitively" : "Guided Learning"})`,
      `Title: ${row.topic}`,
      row.goal ? `Goal: ${row.goal}` : "",
      row.concepts.length ? `Main Concepts: ${row.concepts.join(", ")}` : "",
      d?.discoveries.length ? `Key Discoveries:\n- ${d.discoveries.join("\n- ")}` : "",
      d?.assumptions.length ? `Assumptions Tested:\n- ${d.assumptions.join("\n- ")}` : "",
      d?.misconceptions.length ? `Corrections:\n- ${d.misconceptions.join("\n- ")}` : "",
      d?.formalization ? `Conclusions & Formal Account:\n${d.formalization.explanation}` : "",
      d?.formalization?.equations?.length ? `Artifacts / Equations:\n- ${d.formalization.equations.join("\n- ")}` : "",
      row.sources.length ? `Original Source Refs: ${row.sources.map((s) => s.name).join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const { content, chunks } = chunkText(summaryText, { locationPrefix: `Absorb v${version}` });
    return {
      displayName: `Summary: ${row.topic}`,
      content,
      chunks,
      provenance: {
        kind: "absorb",
        id: row.id,
        title: row.topic,
        subtitle: `Absorb · ${row.mode}`,
        summaryVersion: version,
        sourceCreatedAt: row.createdAt.toISOString(),
        snapshotAt: now,
        concepts: row.concepts,
        findings: d?.discoveries ?? [],
        decisions: [],
        questions: [],
        conclusions: d?.formalization ? [d.formalization.explanation] : [],
        artifacts: d?.formalization?.equations ?? [],
        sourceRefs: row.sources.map((s) => s.name),
      },
    };
  }

  if (kind === "brainstorm") {
    const [row] = await db.select().from(brainstormSessions).where(and(eq(brainstormSessions.id, id), eq(brainstormSessions.userId, userId))).limit(1);
    if (!row) return null;
    const label = getMode("brainstorm", row.mode).label;
    const summaryText = [
      `SESSION SUMMARY — Brainstorm (${label})`,
      `Title: ${row.title}`,
      `Problem Frame: ${row.problem}`,
      row.notes.known.length ? `Known Facts:\n- ${row.notes.known.join("\n- ")}` : "",
      row.notes.assumptions.length ? `Assumptions:\n- ${row.notes.assumptions.join("\n- ")}` : "",
      row.notes.discoveries.length ? `Discoveries:\n- ${row.notes.discoveries.join("\n- ")}` : "",
      row.notes.questions.length ? `Open Questions:\n- ${row.notes.questions.join("\n- ")}` : "",
      row.findings.length ? `Findings:\n- ${row.findings.map((f) => `[${f.kind}] ${f.text}`).join("\n- ")}` : "",
      row.review ? `Conclusions / Review:\n${row.review}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const { content, chunks } = chunkText(summaryText, { locationPrefix: `Brainstorm v${version}` });
    return {
      displayName: `Summary: ${row.title}`,
      content,
      chunks,
      provenance: {
        kind: "brainstorm",
        id: row.id,
        title: row.title,
        subtitle: `Brainstorm · ${label}`,
        summaryVersion: version,
        sourceCreatedAt: row.createdAt.toISOString(),
        snapshotAt: now,
        concepts: [],
        findings: row.findings.map((f) => `[${f.kind}] ${f.text}`),
        decisions: row.notes.discoveries,
        questions: row.notes.questions,
        conclusions: row.review ? [row.review] : [],
        artifacts: [],
        sourceRefs: (row.imports ?? []).map((i) => i.title),
      },
    };
  }

  if (kind === "forge") {
    const [row] = await db.select().from(forgeProjects).where(and(eq(forgeProjects.id, id), eq(forgeProjects.userId, userId))).limit(1);
    if (!row) return null;
    const summaryText = [
      `SESSION SUMMARY — Forge Project (${row.stack} · ${row.mode})`,
      `Project: ${row.name}`,
      `Goal: ${row.goal}`,
      row.files.length ? `Generated Artifacts (${row.files.length} files):\n- ${row.files.map((f) => f.path).join("\n- ")}` : "",
      row.history.length ? `Decisions & Versions:\n- ${row.history.map((h) => `${h.label}: ${h.note}`).join("\n- ")}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const { content, chunks } = chunkText(summaryText, { locationPrefix: `Forge v${version}` });
    return {
      displayName: `Summary: ${row.name}`,
      content,
      chunks,
      provenance: {
        kind: "forge",
        id: row.id,
        title: row.name,
        subtitle: `Forge · ${row.stack}`,
        summaryVersion: version,
        sourceCreatedAt: row.createdAt.toISOString(),
        snapshotAt: now,
        concepts: [row.stack],
        findings: [],
        decisions: row.history.map((h) => `${h.label}: ${h.note}`),
        questions: [],
        conclusions: [],
        artifacts: row.files.map((f) => f.path),
        sourceRefs: (row.imports ?? []).map((i) => i.title),
      },
    };
  }

  if (kind === "simulation") {
    const [row] = await db.select().from(generatedSimulations).where(and(eq(generatedSimulations.id, id), eq(generatedSimulations.userId, userId))).limit(1);
    if (!row) return null;
    const summaryText = [
      `SESSION SUMMARY — Simulation (${row.spec.domain})`,
      `Title: ${row.title}`,
      `Request: ${row.request}`,
      `Summary: ${row.spec.summary}`,
      `Equations:\n- ${row.spec.series.map((s) => `${s.label} = ${s.expression}`).join("\n- ")}`,
      row.spec.assumptions.length ? `Assumptions:\n- ${row.spec.assumptions.join("\n- ")}` : "",
      row.verification ? `Verification: ${row.verification.accuracyStatement}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const { content, chunks } = chunkText(summaryText, { locationPrefix: `Simulation v${version}` });
    return {
      displayName: `Summary: ${row.title}`,
      content,
      chunks,
      provenance: {
        kind: "simulation",
        id: row.id,
        title: row.title,
        subtitle: `Simulation · v${row.version}`,
        summaryVersion: version,
        sourceCreatedAt: row.createdAt.toISOString(),
        snapshotAt: now,
        concepts: [row.spec.domain],
        findings: row.spec.assumptions,
        decisions: [],
        questions: [],
        conclusions: row.verification ? [row.verification.accuracyStatement] : [],
        artifacts: row.spec.series.map((s) => `${s.label} = ${s.expression}`),
        sourceRefs: [],
      },
    };
  }

  if (kind === "vault") {
    const [row] = await db.select().from(vaultItems).where(and(eq(vaultItems.id, id), eq(vaultItems.userId, userId))).limit(1);
    if (!row) return null;
    const summaryText = [`SAVED VAULT NOTE (${row.kind})`, `Title: ${row.title}`, row.body].filter(Boolean).join("\n\n");
    const { content, chunks } = chunkText(summaryText, { locationPrefix: `Vault v${version}` });
    return {
      displayName: `Note: ${row.title}`,
      content,
      chunks,
      provenance: {
        kind: "vault",
        id: row.id,
        title: row.title,
        subtitle: `Vault · ${row.kind}`,
        summaryVersion: version,
        sourceCreatedAt: row.createdAt.toISOString(),
        snapshotAt: now,
        concepts: row.tags,
        findings: [row.body.slice(0, 240)],
        decisions: [],
        questions: [],
        conclusions: [],
        artifacts: [],
        sourceRefs: row.source ? [row.source] : [],
      },
    };
  }

  if (kind === "story") {
    const [row] = await db.select().from(storySessions).where(and(eq(storySessions.id, id), eq(storySessions.userId, userId))).limit(1);
    if (!row) return null;
    const discovered = row.world.clues.filter((c) => row.state.discoveredClueIds.includes(c.id));
    const summaryText = [
      `SESSION SUMMARY — Story Investigation (${row.module} · ${row.genre})`,
      `Title: ${row.title}`,
      `Premise: ${row.premise}`,
      `Status: ${row.status}`,
      discovered.length ? `Discovered Evidence:\n- ${discovered.map((c) => `${c.title}: ${c.summary}`).join("\n- ")}` : "",
      row.state.hypotheses.length ? `Hypotheses:\n- ${row.state.hypotheses.map((h) => h.text).join("\n- ")}` : "",
      row.state.resolution ? `Resolution: ${row.state.resolution.feedback}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const { content, chunks } = chunkText(summaryText, { locationPrefix: `Story v${version}` });
    return {
      displayName: `Summary: ${row.title}`,
      content,
      chunks,
      provenance: {
        kind: "story",
        id: row.id,
        title: row.title,
        subtitle: `Story · ${row.genre}`,
        summaryVersion: version,
        sourceCreatedAt: row.createdAt.toISOString(),
        snapshotAt: now,
        concepts: [],
        findings: discovered.map((c) => `${c.title}: ${c.summary}`),
        decisions: row.state.choicesMade,
        questions: [],
        conclusions: row.state.resolution ? [row.state.resolution.feedback] : [],
        artifacts: [],
        sourceRefs: [],
      },
    };
  }

  return null;
}

export async function listImportableSessions(userId: string, q = "") {
  const [absorb, brainstorm, forge, sims, vault, stories] = await Promise.all([
    db.select().from(absorbSessions).where(eq(absorbSessions.userId, userId)).orderBy(desc(absorbSessions.updatedAt)).limit(30),
    db.select().from(brainstormSessions).where(eq(brainstormSessions.userId, userId)).orderBy(desc(brainstormSessions.updatedAt)).limit(30),
    db.select().from(forgeProjects).where(eq(forgeProjects.userId, userId)).orderBy(desc(forgeProjects.updatedAt)).limit(30),
    db.select().from(generatedSimulations).where(eq(generatedSimulations.userId, userId)).orderBy(desc(generatedSimulations.updatedAt)).limit(30),
    db.select().from(vaultItems).where(eq(vaultItems.userId, userId)).orderBy(desc(vaultItems.updatedAt)).limit(30),
    db.select().from(storySessions).where(eq(storySessions.userId, userId)).orderBy(desc(storySessions.updatedAt)).limit(30),
  ]);

  const items = [
    ...absorb.map((r) => ({
      kind: "absorb" as const,
      id: r.id,
      title: r.topic,
      subtitle: `Absorb · ${r.mode === "intuitive" ? "Learn Intuitively" : "Guided"}`,
      snippet: r.goal || r.concepts.slice(0, 4).join(", ") || "Learning session",
      updatedAt: r.updatedAt.toISOString(),
    })),
    ...brainstorm.map((r) => ({
      kind: "brainstorm" as const,
      id: r.id,
      title: r.title,
      subtitle: `Brainstorm · ${getMode("brainstorm", r.mode).label}`,
      snippet: r.problem.slice(0, 140),
      updatedAt: r.updatedAt.toISOString(),
    })),
    ...forge.map((r) => ({
      kind: "forge" as const,
      id: r.id,
      title: r.name,
      subtitle: `Forge · ${r.stack} · ${r.files.length} files`,
      snippet: r.goal.slice(0, 140),
      updatedAt: r.updatedAt.toISOString(),
    })),
    ...stories.map((r) => ({
      kind: "story" as const,
      id: r.id,
      title: r.title,
      subtitle: `Story · ${r.module} · ${r.genre}`,
      snippet: r.premise.slice(0, 140),
      updatedAt: r.updatedAt.toISOString(),
    })),
    ...sims.map((r) => ({
      kind: "simulation" as const,
      id: r.id,
      title: r.title,
      subtitle: `Simulation · ${r.spec.domain}`,
      snippet: r.request.slice(0, 140),
      updatedAt: r.updatedAt.toISOString(),
    })),
    ...vault.map((r) => ({
      kind: "vault" as const,
      id: r.id,
      title: r.title,
      subtitle: `Vault · ${r.kind}`,
      snippet: r.body.slice(0, 140),
      updatedAt: r.updatedAt.toISOString(),
    })),
  ];

  const needle = q.trim().toLowerCase();
  return (needle ? items.filter((i) => `${i.title} ${i.subtitle} ${i.snippet}`.toLowerCase().includes(needle)) : items).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
}

/**
 * Strictly formats ONLY currently selected, ready sources in the active notebook.
 * Never includes unselected or failed sources. Provides deterministic citation keys [S1#c1].
 */
export function buildSelectedSourcesContext(sources: (typeof notebookSources.$inferSelect | NotebookSourceRecord)[]): {
  promptBlock: string;
  citationCatalog: {
    citeKey: string;
    sourceId: string;
    sourceName: string;
    chunkId: string;
    location: string;
    excerpt: string;
  }[];
} {
  const ready = sources.filter((s) => s.selected && s.extractionStatus === "ready" && s.content.trim().length > 0);
  if (!ready.length) return { promptBlock: "", citationCatalog: [] };

  const catalog: {
    citeKey: string;
    sourceId: string;
    sourceName: string;
    chunkId: string;
    location: string;
    excerpt: string;
  }[] = [];

  const blocks: string[] = [];
  ready.forEach((src, sIdx) => {
    const sNum = sIdx + 1;
    const chunks = (src.chunks ?? []).slice(0, 10);
    const lines: string[] = [`[S${sNum}] "${src.displayName}" (${src.kind}${src.folder ? ` · folder: ${src.folder}` : ""})`];
    if (chunks.length) {
      for (const chunk of chunks) {
        const key = `S${sNum}#${chunk.id}`;
        catalog.push({
          citeKey: key,
          sourceId: src.id,
          sourceName: src.displayName,
          chunkId: chunk.id,
          location: chunk.location ?? chunk.label,
          excerpt: chunk.excerpt.slice(0, 420),
        });
        lines.push(`  [${key}] (${chunk.location ?? chunk.label}): ${chunk.excerpt.slice(0, 520)}`);
      }
    } else {
      const key = `S${sNum}#c1`;
      catalog.push({
        citeKey: key,
        sourceId: src.id,
        sourceName: src.displayName,
        chunkId: "c1",
        location: "Excerpt",
        excerpt: src.content.slice(0, 420),
      });
      lines.push(`  [${key}]: ${src.content.slice(0, 1200)}`);
    }
    blocks.push(lines.join("\n"));
  });

  const promptBlock = [
    "ACTIVE SELECTED NOTEBOOK SOURCES (grounding contract):",
    "1. Only the sources listed below are selected by the user. Do not assume or reference unselected sources.",
    "2. When making a claim from these sources, cite the exact bracketed tag such as [S1#c1].",
    "3. Clearly distinguish facts supported by selected sources from general background knowledge.",
    "4. If the selected sources do not contain an answer, state that clearly instead of guessing or fabricating citations.",
    "",
    ...blocks,
  ]
    .join("\n")
    .slice(0, 18_000);

  return { promptBlock, citationCatalog: catalog };
}

export async function getNotebookSelectedSources(userId: string, notebookId: string) {
  if (!notebookId) return [];
  return db
    .select()
    .from(notebookSources)
    .where(and(eq(notebookSources.userId, userId), eq(notebookSources.notebookId, notebookId)))
    .orderBy(desc(notebookSources.createdAt));
}
