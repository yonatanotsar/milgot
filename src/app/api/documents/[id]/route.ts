import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { readDocument } from "@/lib/documents";
import { audit } from "@/lib/audit";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "נדרשת התחברות" }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });
  const doc = await readDocument(user.id, id);
  if (!doc) return NextResponse.json({ error: "המסמך לא נמצא" }, { status: 404 });
  await audit(user.id, "document.download", "document", id);
  return new NextResponse(new Uint8Array(doc.data), {
    headers: {
      "Content-Type": doc.row.mimeType,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(doc.row.fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
