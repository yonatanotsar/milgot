import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/auth";
import { storeDocument } from "@/lib/documents";
import { audit } from "@/lib/audit";
import { refreshOpenApplications } from "@/lib/applications/service";
import { DOCUMENT_TYPES } from "@/lib/i18n/he";
import { userFromUploadToken } from "@/lib/upload-tokens";

/**
 * Document upload as a plain HTTP endpoint (used by the upload form). Unlike a server action it keeps working
 * in a page that was opened before a new version was deployed, and every failure comes back as a Hebrew message.
 */
export async function POST(req: Request) {
  // Signed-in user, or an upload code from Settings (lets an assistant upload documents for the user, nothing else).
  const viaToken = !(await currentUser()) && req.headers.has("authorization");
  const user = (await currentUser()) ?? (await userFromUploadToken(req.headers.get("authorization")));
  if (!user) return NextResponse.json({ error: "פג תוקף ההתחברות. יש להתחבר מחדש ולנסות שוב." }, { status: 401 });
  let fd: FormData;
  try {
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      // Fallback used by the upload form when a multipart upload fails to leave the phone.
      const b = (await req.json()) as { type?: string; notes?: string; fileName?: string; mimeType?: string; data?: string };
      fd = new FormData();
      fd.set("type", b.type ?? "");
      fd.set("notes", b.notes ?? "");
      fd.set("file", new File([Buffer.from(b.data ?? "", "base64")], b.fileName || "document", { type: b.mimeType ?? "" }));
    } else {
      fd = await req.formData();
    }
  } catch (e) {
    console.error("[upload] could not read the request", e);
    return NextResponse.json({ error: "הקובץ לא הגיע בשלמותו. בדקו את החיבור לאינטרנט ונסו שוב." }, { status: 400 });
  }
  const file = fd.get("file");
  const type = String(fd.get("type") ?? "");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "לא נבחר קובץ להעלאה" }, { status: 400 });
  try {
    const doc = await storeDocument(user.id, {
      type,
      fileName: file.name,
      mimeType: file.type,
      data: Buffer.from(await file.arrayBuffer()),
      notes: String(fd.get("notes") ?? "").trim() || undefined,
    });
    await audit(user.id, viaToken ? "document.upload_by_code" : "document.upload", "document", doc.id, { type });
    await refreshOpenApplications(user.id).catch((e) => console.error("[upload] refreshing applications failed", e));
    revalidatePath("/", "layout");
    return NextResponse.json({ ok: `המסמך "${DOCUMENT_TYPES[type] ?? type}" הועלה. יש לאמת אותו כדי שישמש בבקשות.` });
  } catch (e) {
    const he = e instanceof Error && /[֐-׿]/.test(e.message);
    // Logged without file contents or personal details: enough to diagnose from the hosting dashboard.
    console.error(`[upload] failed: type=${type} mime="${file.type}" size=${file.size}`, he ? (e as Error).message : e);
    return NextResponse.json({ error: he ? (e as Error).message : "שמירת המסמך נכשלה. נסו שוב בעוד רגע." }, { status: he ? 400 : 500 });
  }
}
