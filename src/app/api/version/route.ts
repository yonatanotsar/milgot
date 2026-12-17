import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** The version this server runs; compared by open pages with the version they were loaded with. */
export function GET() {
  return NextResponse.json({ version: process.env.NEXT_PUBLIC_APP_VERSION ?? "" }, { headers: { "Cache-Control": "no-store" } });
}
