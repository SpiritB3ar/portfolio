import {
    OAuthAuthorizationServer,
    OAuthResourceServer,
    insufficientScope,
} from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import {
    ALL_SCOPES,
    BASELINE_SCOPES,
    handleAuthorize,
    type AuthEnv,
    type PortfolioAuthProps,
} from "./auth";
import { createPortfolioMcpServer, type PortfolioToolEnv } from "./mcp";

/**
 * Standalone Cloudflare Workers MCP Server with native OAuth 2.1 authentication.
 *
 * Framework stack:
 *   - `@cloudflare/workers-oauth-provider` (`OAuthAuthorizationServer` +
 *     `OAuthResourceServer` composed in a single Worker — easily splittable
 *     across two Workers over a Service Binding by swapping `validateToken`).
 *   - `agents/mcp/server` (`createMcpHandler` + `getMcpAuthContext`).
 *   - `@modelcontextprotocol/server` v2 + Zod v4 `.strict()` schemas.
 *
 * Standards implemented:
 *   - OAuth 2.1 Authorization Code + PKCE (S256 required for public clients)
 *   - RFC 9728 Protected Resource Metadata (`/.well-known/oauth-protected-resource/mcp`)
 *   - RFC 8414 Authorization Server Metadata (`/.well-known/oauth-authorization-server`)
 *   - RFC 8707 Resource Indicators (audience-bound tokens)
 *   - RFC 9207 Authorization Response Issuer (`iss`)
 *   - RFC 7591 Dynamic Client Registration (`/oauth/register`) + CIMD
 */

export interface Env extends AuthEnv, PortfolioToolEnv {
    /** Canonical OAuth issuer URL (e.g. https://portfolio-mcp.<subd>.workers.dev). */
    ISSUER?: string;
    /** Canonical MCP resource URL (e.g. https://portfolio-mcp.<subd>.workers.dev/mcp). */
    MCP_SERVER_URL?: string;
}

interface OAuthRuntime {
    issuer: string;
    resource: string;
    authorizationServer: OAuthAuthorizationServer<Env>;
    resourceServer: OAuthResourceServer<Env, PortfolioAuthProps>;
}

const runtimeCache = new Map<string, OAuthRuntime>();

function isLoopbackHost(hostname: string): boolean {
    return (
        hostname === "localhost" ||
        hostname === "127.0.0.1" ||
        hostname === "::1" ||
        hostname === "[::1]"
    );
}

/**
 * Resolves canonical `issuer` and `resource` URLs.
 * - Production: uses explicit `env.ISSUER` and `env.MCP_SERVER_URL` (tamper-proof).
 * - Local `wrangler dev` on loopback (`localhost`/`127.0.0.1`): derives `url.origin`
 *   and `${url.origin}/mcp` automatically unless loopback values were explicitly set.
 */
function resolveUrls(request: Request, env: Env): { issuer: string; resource: string } {
    const reqUrl = new URL(request.url);
    const loopbackReq = isLoopbackHost(reqUrl.hostname);

    const configuredIssuer = env.ISSUER?.trim().replace(/\/+$/, "");
    const configuredResource = env.MCP_SERVER_URL?.trim().replace(/\/+$/, "");

    if (loopbackReq) {
        const issuer =
            configuredIssuer && isLoopbackHost(new URL(configuredIssuer).hostname)
                ? configuredIssuer
                : reqUrl.origin;
        const resource =
            configuredResource && isLoopbackHost(new URL(configuredResource).hostname)
                ? configuredResource
                : `${reqUrl.origin}/mcp`;
        return { issuer, resource };
    }

    const issuer = configuredIssuer || reqUrl.origin;
    const resource = configuredResource || `${issuer}/mcp`;
    return { issuer, resource };
}

function getOAuthRuntime(issuer: string, resource: string): OAuthRuntime {
    const key = `${issuer}|${resource}`;
    const existing = runtimeCache.get(key);
    if (existing) return existing;

    const authorizationServer = new OAuthAuthorizationServer<Env>({
        issuer,
        resources: [resource],
        scopesSupported: [...ALL_SCOPES],
        clientIdMetadataDocumentEnabled: true,
        clientRegistrationEndpoint: "/oauth/register",
        authorizeEndpoint: "/authorize",
        tokenEndpoint: "/oauth/token",
    });

    const resourceServer = new OAuthResourceServer<Env, PortfolioAuthProps>({
        resourceMetadata: {
            resource,
            authorization_servers: [issuer],
            bearer_methods_supported: ["header"],
            resource_name: "Ronald Cardenas Portfolio MCP Server",
        },
        requiredScopes: [...BASELINE_SCOPES],
        validateToken: (env) => (targetResource, token) =>
            authorizationServer.validateToken<PortfolioAuthProps>(targetResource, token, env),
        handler: {
            fetch(request, env, ctx) {
                if (!ctx.auth.scope.includes("portfolio:read")) {
                    return insufficientScope(ctx.auth, [...BASELINE_SCOPES]);
                }
                const mcpHandler = createMcpHandler(() => createPortfolioMcpServer(env), {
                    route: "/mcp",
                });
                return mcpHandler(request, env, ctx);
            },
        },
    });

    const runtime: OAuthRuntime = {
        issuer,
        resource,
        authorizationServer,
        resourceServer,
    };
    runtimeCache.set(key, runtime);
    return runtime;
}

export default {
    async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
        const url = new URL(request.url);
        const { issuer, resource } = resolveUrls(request, env);
        const { authorizationServer, resourceServer } = getOAuthRuntime(issuer, resource);

        // 1. Public discovery summary at `/`
        if (url.pathname === "/" && request.method === "GET") {
            return Response.json({
                name: "dranzr-portfolio-mcp",
                version: "2.0.0",
                framework: "cloudflare-agents-sdk + @cloudflare/workers-oauth-provider",
                auth: "OAuth 2.1 (PKCE S256 + RFC 9728 + RFC 8414 + RFC 8707 + CIMD/DCR)",
                endpoints: {
                    mcp: resource,
                    protectedResourceMetadata: `${issuer}/.well-known/oauth-protected-resource/mcp`,
                    authorizationServerMetadata: `${issuer}/.well-known/oauth-authorization-server`,
                    authorize: `${issuer}/authorize`,
                    token: `${issuer}/oauth/token`,
                    register: `${issuer}/oauth/register`,
                },
                scopes: {
                    baseline: BASELINE_SCOPES,
                    supported: ALL_SCOPES,
                },
            });
        }

        // 2. Interactive OAuth 2.1 consent & sign-in endpoint
        if (url.pathname === "/authorize") {
            return handleAuthorize(request, env, authorizationServer);
        }

        // 3. Protected MCP Resource + RFC 9728 Protected Resource Metadata
        if (
            url.pathname === "/mcp" ||
            url.pathname.startsWith("/mcp/") ||
            url.pathname === "/.well-known/oauth-protected-resource" ||
            url.pathname.startsWith("/.well-known/oauth-protected-resource/")
        ) {
            return resourceServer.fetch(request, env, ctx);
        }

        // 4. Authorization Server protocol routes (RFC 8414 metadata, /oauth/token, /oauth/register)
        return authorizationServer.fetch(request, env, ctx);
    },

    async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
        const issuer = env.ISSUER?.trim().replace(/\/+$/, "");
        const resource = env.MCP_SERVER_URL?.trim().replace(/\/+$/, "");
        if (!issuer || !resource) return;
        const { authorizationServer } = getOAuthRuntime(issuer, resource);
        await authorizationServer.purgeExpiredData(env);
    },
} satisfies ExportedHandler<Env>;
