import { NextRequest, NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE } from "@/lib/admin-session";

export async function POST(request: NextRequest) {
    const isHttps =
        process.env.NODE_ENV === "production" ||
        request.nextUrl.protocol === "https:";

    const response = NextResponse.json({ authenticated: false });
    response.cookies.set(ADMIN_SESSION_COOKIE, "", {
        httpOnly: true,
        sameSite: "lax",
        secure: isHttps,
        path: "/",
        maxAge: 0,
    });
    return response;
}
