import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { notebooks, notebookSources } from "@/db/schema";
import { currentUser, getOrCreateGuestUser } from "@/lib/auth";
import { extractFromBuffer } from "@/lib/sources";

export const dynamic = "force-dynamic";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function parseLabels(raw: FormDataEntryValue | null): string[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === "string").map((v) => v.trim().slice(0, 40)).filter(Boolean).slice(0, 12);
    }
  } catch {
    // Fallback comma-separated labels
  }
  return raw
    .split(",")
    .map((s) => s.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 12);
}

export async function POST(request: Request) {
  try {
    const user = (await currentUser()) ?? (await getOrCreateGuestUser());
    if (!user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const form = await request.formData();
    const file = form.get("file");
    const notebookId = String(form.get("notebookId") ?? "").trim();
    const folder = String(form.get("folder") ?? "").trim().slice(0, 80);
    const labels = parseLabels(form.get("labels"));

    if (!notebookId) {
      return NextResponse.json({ error: "notebookId is required." }, { status: 400 });
    }
    const [notebook] = await db
      .select()
      .from(notebooks)
      .where(and(eq(notebooks.id, notebookId), eq(notebooks.userId, user.id)))
      .limit(1);
    if (!notebook) {
      return NextResponse.json({ error: "Notebook not found." }, { status: 404 });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Attach a file under the 'file' form field." }, { status: 400 });
    }
    if (file.size === 0) {
      return NextResponse.json({ error: "Uploaded file is empty." }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File exceeds the 10 MB upload limit." }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const extraction = await extractFromBuffer({
      fileName: file.name || "uploaded-file",
      mimeType: file.type || "application/octet-stream",
      buffer,
    });

    const isReady = extraction.extractionStatus === "ready";
    const [source] = await db
      .insert(notebookSources)
      .values({
        userId: user.id,
        notebookId,
        kind: "file",
        displayName: (file.name || "Uploaded file").slice(0, 180),
        sourceRef: (file.name || "").slice(0, 300),
        mimeType: (file.type || "application/octet-stream").slice(0, 120),
        folder,
        labels,
        content: extraction.content,
        chunks: extraction.chunks,
        extractionStatus: extraction.extractionStatus,
        processingStatus: extraction.extractionStatus,
        errorMessage: extraction.errorMessage,
        selected: isReady,
        version: 1,
        importedRef: null,
        metadata: extraction.metadata,
      })
      .returning();

    await db.update(notebooks).set({ updatedAt: new Date() }).where(eq(notebooks.id, notebookId));

    return NextResponse.json({ source });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
