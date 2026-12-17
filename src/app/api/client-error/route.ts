import { NextResponse } from "next/server";

/** Errors shown to the user in the browser, reported so they appear in the server log. No personal data is sent. */
export async function POST(req: Request) {
  try {
    const b = (await req.json()) as { message?: string; digest?: string; path?: string };
    console.error(`[client-error] path=${String(b.path ?? "").slice(0, 200)} digest=${String(b.digest ?? "")} message=${String(b.message ?? "").slice(0, 500)}`);
  } catch {}
  return NextResponse.json({ ok: true });
}
