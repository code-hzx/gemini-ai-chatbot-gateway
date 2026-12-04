import { NextRequest, NextResponse } from "next/server";
import { privateHeaders, sessionName, validSession } from "@/lib/shared-login";

export async function middleware(request: NextRequest) {
  const { pathname, origin } = request.nextUrl;
  const isApi = pathname === "/api" || pathname.startsWith("/api/");
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    const caller = request.headers.get("origin");
    if (request.headers.get("sec-fetch-site") === "cross-site" || (caller !== null && caller !== origin)) {
      return NextResponse.json({ error: "请从本站页面发起请求。" }, { status: 403, headers: privateHeaders });
    }
  }
  // Only these routes are public. Every new model endpoint is private by default.
  if (pathname === "/api/login") return NextResponse.next({ headers: privateHeaders });
  const authenticated = await validSession(request.cookies.get(sessionName)?.value);
  if (pathname === "/login" && !authenticated) return NextResponse.next({ headers: privateHeaders });
  if ((pathname === "/login" && authenticated) || (!authenticated && !isApi)) {
    const url = request.nextUrl.clone();
    url.pathname = authenticated ? "/" : "/login";
    url.search = "";
    return NextResponse.redirect(url, { status: 303, headers: privateHeaders });
  }
  if (!authenticated) return NextResponse.json({ error: "请先登录。" }, { status: 401, headers: privateHeaders });
  return NextResponse.next({ headers: privateHeaders });
}

export const config = { matcher: "/((?!_next/static/).*)" };
