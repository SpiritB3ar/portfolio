import type { NextRequest } from "next/server";

/**
 * Server-only admin authentication using signed HttpOnly session cookies
 * (Web Crypto HMAC-SHA256 — works identically on Cloudflare Workers and Node).
 *
 * - Browser sessions (`/admin`): sign in once at `/admin/login` with
 *   `ADMIN_API_KEY` and receive an `HttpOnly; SameSite=Lax` signed cookie.
 *   No admin secret is ever bundled into client JS.
 * - Automation / CLI / Cron: `x-api-key: <ADMIN_API_KEY>` continues to work
 *   alongside the session cookie.
 */

export const ADMIN_SESSION_COOKIE = "admin_session";
export const ADMIN_SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60; // 7 days

const TOKEN_DOMAIN = "portfolio-admin-v1";

function getAdminKey(): string {
    return process.env.ADMIN_API_KEY ?? "";
}

function getSigningSecret(): string {
    return process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_API_KEY || "";
}

/** Constant-time UTF-8 string comparison (avoids timing side-channels without node:crypto). */
function timingSafeEqual(a: string, b: string): boolean {
    const enc = new TextEncoder();
    const ab = enc.encode(a);
    const bb = enc.encode(b);
    const len = Math.max(ab.length, bb.length);
    let diff = ab.length ^ bb.length;
    for (let i = 0; i < len; i++) {
        diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
    }
    return diff === 0;
}

async function signPayload(payload: string, secret: string): Promise<string> {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
        "raw",
        enc.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    );
    const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
    return Array.from(new Uint8Array(sig))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
}

export function verifyAdminKey(candidate: string | null | undefined): boolean {
    const expected = getAdminKey();
    if (!expected || !candidate) return false;
    return timingSafeEqual(candidate, expected);
}

export async function createAdminSessionToken(): Promise<string> {
    const secret = getSigningSecret();
    if (!secret) {
        throw new Error("ADMIN_API_KEY is not configured");
    }
    const exp = Math.floor(Date.now() / 1000) + ADMIN_SESSION_MAX_AGE_SEC;
    const sig = await signPayload(`${TOKEN_DOMAIN}:${exp}`, secret);
    return `${exp}.${sig}`;
}

export async function verifyAdminSessionToken(
    token: string | null | undefined
): Promise<boolean> {
    const secret = getSigningSecret();
    if (!secret || !token) return false;

    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const [expRaw, providedSig] = parts;
    if (!/^\d+$/.test(expRaw) || !/^[0-9a-f]{64}$/i.test(providedSig)) {
        return false;
    }

    const exp = Number.parseInt(expRaw, 10);
    if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) {
        return false;
    }

    const expectedSig = await signPayload(`${TOKEN_DOMAIN}:${exp}`, secret);
    return timingSafeEqual(providedSig.toLowerCase(), expectedSig);
}

/**
 * True when the request carries either a valid `x-api-key` header (cron/CLI)
 * or a valid signed `admin_session` HttpOnly cookie (browser `/admin`).
 */
export async function isAdminRequest(req: NextRequest): Promise<boolean> {
    if (verifyAdminKey(req.headers.get("x-api-key"))) {
        return true;
    }
    const cookie = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    return verifyAdminSessionToken(cookie);
}
