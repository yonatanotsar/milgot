import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { demoSubmissions } from "@/lib/db/schema";
import { DEMO_FORMS } from "@/lib/demo-forms";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!DEMO_FORMS[slug]) return NextResponse.json({ error: "טופס לא קיים" }, { status: 404 });
  const fd = await req.formData();
  const payload: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k === "password") continue;
    payload[k] = typeof v === "string" ? v : { fileName: v.name, size: v.size };
  }
  const ref = `DEMO-${Math.floor(100000 + Math.random() * 900000)}`;
  payload.reference = ref;
  await db.insert(demoSubmissions).values({ formSlug: slug, payload });
  return NextResponse.redirect(new URL(`/demo-forms/${slug}/done?ref=${ref}`, req.url), 303);
}
