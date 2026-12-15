// Encrypted document storage and text extraction.
// Extracted text is stored (encrypted) as a helper only: a document counts as "verified" solely when the user confirms it.
import { readFile, writeFile, unlink } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "./db";
import { documentContents, documents, type DocumentRow } from "./db/schema";
import { decryptBuffer, decryptString, encryptBuffer, encryptString, sha256 } from "./crypto";
import { DOCUMENT_TYPES } from "./i18n/he";
import { enqueue, queueMode } from "./automation/queue";

const run = promisify(execFile);

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export async function storeDocument(userId: string, input: { type: string; fileName: string; mimeType: string; data: Buffer; notes?: string }) {
  if (!DOCUMENT_TYPES[input.type]) throw new Error("סוג מסמך לא מוכר");
  if (input.data.length === 0) throw new Error("הקובץ ריק");
  if (input.data.length > MAX_UPLOAD_BYTES) throw new Error("הקובץ גדול מדי (מקסימום 15MB)");
  if (!ALLOWED_MIME.has(input.mimeType)) throw new Error("סוג הקובץ אינו נתמך. ניתן להעלות PDF, תמונה, Word או טקסט");
  // OCR needs the tesseract binary; in queue mode it runs in the background runner instead of the web server.
  const deferOcr = queueMode() && input.mimeType.startsWith("image/");
  const { text, method } = deferOcr ? { text: null, method: "ocr-pending" } : await extractText(input.data, input.mimeType);
  const [row] = await db
    .insert(documents)
    .values({
      userId,
      type: input.type,
      fileName: input.fileName.slice(0, 200),
      mimeType: input.mimeType,
      size: input.data.length,
      sha256: sha256(input.data),
      status: "uploaded",
      extractedText: text ? encryptString(text.slice(0, 50_000)) : null,
      extractionMethod: method,
      notes: input.notes,
    })
    .returning();
  await db.insert(documentContents).values({ documentId: row.id, content: encryptBuffer(input.data) });
  if (deferOcr) await enqueue("ocr", row.id, userId);
  return row;
}

/** Runs OCR for a stored image document (called by the background runner). */
export async function ocrStoredDocument(id: string) {
  const row = await db.query.documents.findFirst({ where: eq(documents.id, id) });
  if (!row) return;
  const { text, method } = await ocrImage(await rawContent(row));
  await db
    .update(documents)
    .set({ extractedText: text ? encryptString(text.slice(0, 50_000)) : null, extractionMethod: method })
    .where(eq(documents.id, id));
}

async function rawContent(row: DocumentRow): Promise<Buffer> {
  const blob = await db.query.documentContents.findFirst({ where: eq(documentContents.documentId, row.id) });
  if (blob) return decryptBuffer(Buffer.from(blob.content));
  if (row.storagePath) return decryptBuffer(await readFile(row.storagePath));
  throw new Error("תוכן המסמך לא נמצא");
}

export async function readDocument(userId: string, id: string): Promise<{ row: DocumentRow; data: Buffer } | null> {
  const row = await db.query.documents.findFirst({ where: and(eq(documents.id, id), eq(documents.userId, userId)) });
  if (!row) return null;
  return { row, data: await rawContent(row) };
}

export async function deleteDocument(userId: string, id: string) {
  const row = await db.query.documents.findFirst({ where: and(eq(documents.id, id), eq(documents.userId, userId)) });
  if (!row) return;
  if (row.storagePath) await unlink(row.storagePath).catch(() => undefined);
  await db.delete(documents).where(eq(documents.id, id));
}

export function documentText(row: DocumentRow): string | null {
  return row.extractedText ? decryptString(row.extractedText) : null;
}

/** Writes a decrypted copy to a temp file (for browser upload during automated submission). Caller must delete it. */
export async function decryptToTempFile(userId: string, id: string): Promise<string | null> {
  const doc = await readDocument(userId, id);
  if (!doc) return null;
  const safe = doc.row.fileName.replace(/[^\w.\-א-ת]/g, "_");
  const p = path.join(tmpdir(), `milgot-${randomUUID()}-${safe}`);
  await writeFile(p, doc.data, { mode: 0o600 });
  return p;
}

async function extractText(data: Buffer, mime: string): Promise<{ text: string | null; method: string | null }> {
  try {
    if (mime === "text/plain") return { text: data.toString("utf8"), method: "text" };
    if (mime === "application/pdf") {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(data));
      const { text } = await pdfText(pdf, { mergePages: true });
      const t = (Array.isArray(text) ? text.join("\n") : text).trim();
      if (t.length > 20) return { text: t, method: "pdf" };
      return { text: null, method: "pdf-scanned (ללא שכבת טקסט)" };
    }
    if (mime.startsWith("image/")) return await ocrImage(data);
  } catch (err) {
    console.error("[documents] text extraction failed", err);
  }
  return { text: null, method: null };
}

/** OCR via the system `tesseract` binary (heb+eng) when installed. */
async function ocrImage(data: Buffer): Promise<{ text: string | null; method: string | null }> {
  const p = path.join(tmpdir(), `milgot-ocr-${randomUUID()}`);
  try {
    await writeFile(p, data, { mode: 0o600 });
    const { stdout } = await run("tesseract", [p, "stdout", "-l", "heb+eng"], { timeout: 60_000 });
    return { text: stdout.trim() || null, method: "ocr" };
  } catch {
    return { text: null, method: "ocr-unavailable" };
  } finally {
    await unlink(p).catch(() => undefined);
  }
}
