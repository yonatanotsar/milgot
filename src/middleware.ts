import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

const PUBLIC = ["/login", "/register", "/demo-forms", "/api/demo-forms", "/api/cron", "/api/health", "/api/client-error", "/api/version"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  // Upload with an upload code (Authorization header): the route itself checks the code.
  if ((pathname === "/api/documents/upload" || pathname === "/api/applications/refresh" || pathname === "/api/studies/mail") && req.headers.get("authorization")?.startsWith("Bearer mlg_up_")) return NextResponse.next();
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const userId = token ? await verifySession(token) : null;
  if (!userId) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "נדרשת התחברות" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|icons/).*)"],
};
