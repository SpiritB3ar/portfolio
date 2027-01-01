import { NextRequest, NextResponse } from "next/server";
import {
    ADMIN_SESSION_COOKIE,
    isAdminRequest,
    verifyAdminSessionToken,
} from "@/lib/admin-session";

// POST/PUT/DELETE on every other `/api/*` route is authoring-only and
// requires either a signed `admin_session` HttpOnly cookie (browser `/admin`)
// or `x-api-key` matching `ADMIN_API_KEY` (cron/CLI). These routes are the
// deliberate public exceptions (each rate-limited in its own handler).
const PUBLIC_API = new Set([
    "/api/assistant",
    "/api/transcribe",
    "/api/health",
    "/api/admin/login",
    "/api/admin/logout",
]);

// Canonical host is the apex. `www.dranzr.com` still carries a legacy Vercel
// CNAME, so requests there are 301'd to the apex (path + query preserved)
// instead of ever reaching that origin.
export async function proxy(req: NextRequest) {
    const host = (req.headers.get("host") ?? "").split(":")[0];

    if (host.startsWith("www.")) {
        const url = req.nextUrl.clone();
        url.host = host.slice(4);
        url.protocol = "https:";
        url.port = "";
        return NextResponse.redirect(url, 301);
    }

    const { pathname } = req.nextUrl;

    // Gate `/admin` UI pages behind the signed HttpOnly session cookie.
    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
        const sessionCookie = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
        const authed = await verifyAdminSessionToken(sessionCookie);

        if (pathname === "/admin/login") {
            if (authed) {
                const url = req.nextUrl.clone();
                url.pathname = "/admin";
                url.search = "";
                return NextResponse.redirect(url);
            }
            return NextResponse.next();
        }

        if (!authed) {
            const url = req.nextUrl.clone();
            url.pathname = "/admin/login";
            url.search = `?next=${encodeURIComponent(pathname)}`;
            return NextResponse.redirect(url);
        }
        return NextResponse.next();
    }

    // Public pages, assets, and public API routes pass through untouched.
    if (!pathname.startsWith("/api/") || PUBLIC_API.has(pathname)) {
        return NextResponse.next();
    }

    // Public GETs stay readable; RAG admin GETs enforce their own check.
    if (req.method === "GET") {
        return NextResponse.next();
    }

    if (await isAdminRequest(req)) {
        return NextResponse.next();
    }

    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
}

export const config = {
    // Every route except immutable Next assets (which the ASSETS binding
    // serves before the worker runs) — needed so the www redirect and `/admin`
    // session gate apply to pages, not just the API.
    matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
