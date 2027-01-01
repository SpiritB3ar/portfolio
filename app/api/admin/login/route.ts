import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fail, parseBody, serverError } from "@/lib/api";
import {
    ADMIN_SESSION_COOKIE,
    ADMIN_SESSION_MAX_AGE_SEC,
    createAdminSessionToken,
    verifyAdminKey,
} from "@/lib/admin-session";
import { isRateLimited } from "@/lib/ai/rate-limit";

const loginSchema = z.object({
    key: z.string().min(1, "Admin key is required"),
});

export async function POST(request: NextRequest) {
    try {
        const ip =
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
            "unknown";
        if (isRateLimited(`admin-login:${ip}`)) {
            return fail(429, "Too many login attempts. Please wait a minute and try again.");
        }

        if (!process.env.ADMIN_API_KEY) {
            return fail(503, "Admin authentication is not configured.");
        }

        const parsed = await parseBody(request, loginSchema);
        if ("response" in parsed) return parsed.response;

        if (!verifyAdminKey(parsed.data.key)) {
            return fail(401, "Invalid admin key");
        }

        const token = await createAdminSessionToken();
        const isHttps =
            process.env.NODE_ENV === "production" ||
            request.nextUrl.protocol === "https:";

        const response = NextResponse.json({ authenticated: true });
        response.cookies.set(ADMIN_SESSION_COOKIE, token, {
            httpOnly: true,
            sameSite: "lax",
            secure: isHttps,
            path: "/",
            maxAge: ADMIN_SESSION_MAX_AGE_SEC,
        });
        return response;
    } catch (error) {
        return serverError(error, "Failed to sign in");
    }
}
