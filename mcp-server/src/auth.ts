import {
    AuthorizationError,
    CimdFetchError,
    type ConsentDescription,
    type OAuthAuthorizationServer,
} from "@cloudflare/workers-oauth-provider";

/**
 * OAuth 2.1 scopes, server-side authorization claims, and consent UI
 * built on `@cloudflare/workers-oauth-provider`.
 *
 * Security invariants:
 *   - Identity (`userId`, `role`, `scopes`) is minted strictly server-side
 *     during `/authorize` and encrypted into the OAuth access token `props`.
 *   - Elevated scope (`rag:diagnostics`) requires constant-time verification
 *     of `env.ADMIN_API_KEY` on the server; raw keys are NEVER stored in
 *     `props`, returned to MCP clients, or logged.
 *   - All client-supplied strings (`clientName`, `clientDomain`, `redirectHost`,
 *     `scope`) are HTML-escaped before rendering to prevent XSS.
 *   - Consent forms carry only a single-use server-side `handle` bound to a
 *     `__Host-` browser cookie with anti-framing headers (`beginConsent`).
 */

export const ALL_SCOPES = ["portfolio:read", "rag:diagnostics"] as const;
export type McpScope = (typeof ALL_SCOPES)[number];

export const BASELINE_SCOPES: readonly McpScope[] = ["portfolio:read"];

export interface PortfolioAuthProps extends Record<string, unknown> {
    userId: string;
    displayName: string;
    role: "public" | "admin";
    scopes: McpScope[];
}

export interface AuthEnv {
    OAUTH_KV: KVNamespace;
    ADMIN_API_KEY?: string;
}

const SCOPE_LABELS: Record<McpScope, { title: string; description: string; privileged?: boolean }> = {
    "portfolio:read": {
        title: "Read public portfolio data",
        description:
            "Access Ronald Cardenas's profile, work experience, published projects, and semantic RAG search (read-only).",
    },
    "rag:diagnostics": {
        title: "RAG diagnostics (Admin only)",
        description:
            "Inspect Vectorize index health, document/chunk counts, and refresh schedule. Requires Admin API key.",
        privileged: true,
    },
};

export function timingSafeEqual(a: string, b: string): boolean {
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

export function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function isSupportedScope(value: string): value is McpScope {
    return (ALL_SCOPES as readonly string[]).includes(value);
}

/**
 * Produces a safe `userId` containing no `:` characters (required by
 * `@cloudflare/workers-oauth-provider`'s `{userId}:{grantId}:{secret}` format).
 */
function buildVisitorUserId(rawName: string): string {
    const slug = rawName
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 32);
    return slug ? `visitor-${slug}` : "visitor-guest";
}

function renderShell(title: string, body: string): string {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: #0b1114;
      color: #e6eef0;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      line-height: 1.5;
    }
    .card {
      width: 100%;
      max-width: 480px;
      background: #111a1e;
      border: 1px solid #1e2f36;
      border-radius: 14px;
      padding: 28px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }
    .eyebrow {
      font-size: 12px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #2dd4bf;
      font-weight: 600;
      margin: 0 0 8px;
    }
    h1 {
      font-size: 20px;
      margin: 0 0 10px;
      color: #f8fafc;
    }
    p { margin: 0 0 14px; color: #9fb3bc; font-size: 14px; }
    .meta {
      background: #0d1519;
      border: 1px solid #1d2d34;
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 16px;
      font-size: 13px;
      color: #b7c9d1;
    }
    .warn {
      background: rgba(245, 158, 11, 0.1);
      border: 1px solid rgba(245, 158, 11, 0.35);
      color: #fcd34d;
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 13px;
      margin-bottom: 16px;
    }
    .error-box {
      background: rgba(239, 68, 68, 0.12);
      border: 1px solid rgba(239, 68, 68, 0.4);
      color: #fca5a5;
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 13px;
      margin-bottom: 16px;
    }
    .scope-list {
      display: grid;
      gap: 10px;
      margin: 14px 0 18px;
    }
    .scope-item {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      background: #0d1519;
      border: 1px solid #1d2d34;
      border-radius: 10px;
      padding: 12px;
      cursor: pointer;
    }
    .scope-item input { margin-top: 3px; accent-color: #14b8a6; }
    .scope-title { display: block; font-size: 14px; font-weight: 600; color: #f1f5f9; }
    .scope-code {
      display: inline-block;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      color: #5eead4;
      background: rgba(20, 184, 166, 0.12);
      padding: 1px 6px;
      border-radius: 5px;
      margin-left: 6px;
    }
    .scope-desc { display: block; font-size: 12px; color: #8da3ad; margin-top: 3px; }
    .field { margin-bottom: 14px; }
    .field label { display: block; font-size: 13px; font-weight: 500; color: #cbd5e1; margin-bottom: 6px; }
    .field input[type="text"],
    .field input[type="password"] {
      width: 100%;
      padding: 9px 12px;
      border-radius: 8px;
      border: 1px solid #263942;
      background: #0a1013;
      color: #f8fafc;
      font-size: 14px;
    }
    .field small { display: block; margin-top: 4px; font-size: 12px; color: #7e96a1; }
    .actions {
      display: flex;
      gap: 10px;
      margin-top: 20px;
    }
    button {
      flex: 1;
      padding: 10px 14px;
      border-radius: 9px;
      border: 1px solid transparent;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-primary {
      background: #14b8a6;
      color: #06211e;
    }
    .btn-primary:hover { background: #2dd4bf; }
    .btn-secondary {
      background: transparent;
      color: #cbd5e1;
      border-color: #2c404a;
    }
    .btn-secondary:hover { background: #18252b; }
  </style>
</head>
<body>
  <main class="card">
    ${body}
  </main>
</body>
</html>`;
}

export function renderConsentPage(
    details: ConsentDescription,
    handle: string,
    hasAdminKeyConfigured: boolean
): string {
    const clientName = escapeHtml(details.clientName);
    const redirectHost = escapeHtml(details.redirectHost);

    const originNote = details.clientDomain
        ? `Published by <strong>${escapeHtml(details.clientDomain)}</strong>.`
        : "Self-registered client (Dynamic Client Registration); its name is not independently verified.";

    const requested = new Set(details.scope.filter(isSupportedScope));
    const availableScopes: McpScope[] = hasAdminKeyConfigured
        ? ["portfolio:read", "rag:diagnostics"]
        : ["portfolio:read"];

    const scopeItems = availableScopes
        .map((scope) => {
            const meta = SCOPE_LABELS[scope];
            const checked =
                scope === "portfolio:read" || (meta.privileged && requested.has(scope))
                    ? "checked"
                    : "";
            const requiredAttr = scope === "portfolio:read" ? "required" : "";
            return `<label class="scope-item">
        <input type="checkbox" name="scope" value="${escapeHtml(scope)}" ${checked} ${requiredAttr} />
        <span>
          <span class="scope-title">${escapeHtml(meta.title)}<span class="scope-code">${escapeHtml(scope)}</span></span>
          <span class="scope-desc">${escapeHtml(meta.description)}</span>
        </span>
      </label>`;
        })
        .join("\n");

    const loopbackWarning = details.redirectIsLoopback
        ? `<div class="warn"><strong>Local application notice:</strong> Access will be sent to an app running on your computer (<code>${redirectHost}</code>). Continue only if you just initiated this sign-in.</div>`
        : "";

    const adminKeyField = hasAdminKeyConfigured
        ? `<div class="field">
        <label for="admin_key">Admin API key (required only if <code>rag:diagnostics</code> is selected)</label>
        <input id="admin_key" name="admin_key" type="password" autocomplete="off" placeholder="Leave blank for Recruiter / Public access" />
        <small>Verified server-side in constant time. Never stored in the token or shared with the MCP client.</small>
      </div>`
        : "";

    const body = `
    <p class="eyebrow">Ronald Cardenas · Portfolio MCP (OAuth 2.1)</p>
    <h1>Authorize ${clientName}?</h1>
    <div class="meta">
      <div>${originNote}</div>
      <div style="margin-top:6px">Tokens will be redirected to <strong>${redirectHost}</strong>.</div>
    </div>
    ${loopbackWarning}
    <form method="post">
      <input type="hidden" name="handle" value="${escapeHtml(handle)}" />
      <div class="field">
        <label for="display_name">Your name or label (optional)</label>
        <input id="display_name" name="display_name" type="text" maxlength="60" placeholder="e.g. Recruiter at Acme" />
      </div>
      <div class="scope-list">
        ${scopeItems}
      </div>
      ${adminKeyField}
      <div class="actions">
        <button type="submit" name="decision" value="deny" class="btn-secondary">Deny</button>
        <button type="submit" name="decision" value="approve" class="btn-primary">Approve Access</button>
      </div>
    </form>`;

    return renderShell(`Authorize ${details.clientName}`, body);
}

export function renderErrorPage(title: string, message: string): string {
    const body = `
    <p class="eyebrow">Ronald Cardenas · Portfolio MCP (OAuth 2.1)</p>
    <h1>${escapeHtml(title)}</h1>
    <div class="error-box">${escapeHtml(message)}</div>
    <p>Close this window or restart the OAuth authorization flow from your MCP client.</p>`;
    return renderShell(title, body);
}

/**
 * Handles GET and POST `/authorize` using Cloudflare Workers OAuth Provider's
 * consent transaction helpers (`parseAuthRequest`, `describeConsent`,
 * `beginConsent`, `approveConsent`, `denyConsent`, `completeAuthorization`).
 */
export async function handleAuthorize<E extends AuthEnv>(
    request: Request,
    env: E,
    authorizationServer: OAuthAuthorizationServer<E>
): Promise<Response> {
    const oauth = authorizationServer.getOAuthApi(env);

    try {
        if (request.method === "GET") {
            const authRequest = await oauth.parseAuthRequest(request);
            // Describe client first so a failed CIMD lookup writes nothing to KV.
            const details = await oauth.describeConsent(authRequest);
            const consent = await oauth.beginConsent(authRequest);
            consent.headers.set("Content-Type", "text/html; charset=utf-8");
            const html = renderConsentPage(
                details,
                consent.handle,
                Boolean(env.ADMIN_API_KEY?.trim())
            );
            return new Response(html, { status: 200, headers: consent.headers });
        }

        if (request.method === "POST") {
            const form = await request.formData();
            const handle = String(form.get("handle") ?? "").trim();
            if (!handle) {
                return new Response(
                    renderErrorPage("Invalid request", "Missing consent handle."),
                    { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
                );
            }

            if (form.get("decision") !== "approve") {
                const denied = await oauth.denyConsent(request, handle);
                return new Response(null, { status: 302, headers: denied.headers });
            }

            const selectedScopes = Array.from(
                new Set(
                    form
                        .getAll("scope")
                        .map((v) => String(v).trim())
                        .filter(isSupportedScope)
                )
            );
            if (!selectedScopes.includes("portfolio:read")) {
                selectedScopes.unshift("portfolio:read");
            }

            const wantsAdmin = selectedScopes.includes("rag:diagnostics");
            let isAdmin = false;
            if (wantsAdmin) {
                const expectedKey = env.ADMIN_API_KEY?.trim() ?? "";
                const suppliedKey = String(form.get("admin_key") ?? "").trim();
                if (!expectedKey || !suppliedKey || !timingSafeEqual(suppliedKey, expectedKey)) {
                    return new Response(
                        renderErrorPage(
                            "Admin authorization failed",
                            "A valid server Admin API key is required for the rag:diagnostics scope. Go back to retry or uncheck rag:diagnostics for public portfolio access."
                        ),
                        {
                            status: 403,
                            headers: {
                                "Content-Type": "text/html; charset=utf-8",
                                "Cache-Control": "no-store",
                                "X-Frame-Options": "DENY",
                            },
                        }
                    );
                }
                isAdmin = true;
            }

            const approved = await oauth.approveConsent(request, handle, {
                scope: selectedScopes,
            });

            const rawDisplayName = String(form.get("display_name") ?? "").trim().slice(0, 60);
            const grantedScopes = approved.request.scope.filter(isSupportedScope);

            const props: PortfolioAuthProps = isAdmin
                ? {
                      userId: "admin",
                      displayName: "Ronald Cardenas (Admin)",
                      role: "admin",
                      scopes: grantedScopes,
                  }
                : {
                      userId: buildVisitorUserId(rawDisplayName),
                      displayName: rawDisplayName || "Recruiter / Visitor",
                      role: "public",
                      scopes: grantedScopes.filter((s) => s !== "rag:diagnostics"),
                  };

            const { redirectTo } = await oauth.completeAuthorization({
                request: approved.request,
                userId: props.userId,
                metadata: {
                    role: props.role,
                    displayName: props.displayName,
                },
                scope: props.scopes,
                props,
            });

            approved.headers.set("Location", redirectTo);
            return new Response(null, { status: 302, headers: approved.headers });
        }

        return new Response("Method Not Allowed", {
            status: 405,
            headers: { Allow: "GET, POST" },
        });
    } catch (error) {
        if (error instanceof AuthorizationError && error.redirectTo) {
            return Response.redirect(error.redirectTo, 302);
        }
        if (error instanceof AuthorizationError || error instanceof CimdFetchError) {
            const msg =
                error instanceof AuthorizationError
                    ? error.description
                    : "The MCP client's metadata document could not be verified.";
            return new Response(renderErrorPage("Authorization error", msg), {
                status: 400,
                headers: {
                    "Content-Type": "text/html; charset=utf-8",
                    "Cache-Control": "no-store",
                },
            });
        }
        throw error;
    }
}
