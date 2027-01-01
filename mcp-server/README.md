# Portfolio MCP Server (Cloudflare Agents SDK + OAuth 2.1)

Standalone Cloudflare Worker implementing a remote Model Context Protocol (MCP) server for `dranzr.com` using:

- **Cloudflare Agents SDK** (`agents/mcp/server` → `createMcpHandler` + `getMcpAuthContext`)
- **Cloudflare Workers OAuth Provider** (`@cloudflare/workers-oauth-provider` → `OAuthAuthorizationServer` + `OAuthResourceServer`)
- **MCP SDK v2** (`@modelcontextprotocol/server`) + **Zod v4** `.strict()` input schemas
- **Cloudflare Workers AI** (`@cf/baai/bge-m3`) + **Cloudflare Vectorize** (`portfolio-rag`) direct edge bindings

## OAuth 2.1 Architecture

Composed in a single Worker using Cloudflare's split-role classes (`OAuthAuthorizationServer` + `OAuthResourceServer`), cleanly splittable into two Workers over a Service Binding by swapping `validateToken`:

- **RFC 9728 Protected Resource Metadata**: `GET /.well-known/oauth-protected-resource/mcp`
- **RFC 8414 Authorization Server Metadata**: `GET /.well-known/oauth-authorization-server`
- **Client Registration**: CIMD (`clientIdMetadataDocumentEnabled: true` + `global_fetch_strictly_public`) and RFC 7591 Dynamic Client Registration (`POST /oauth/register`)
- **Authorization & Consent**: `GET/POST /authorize` built with `parseAuthRequest`, `describeConsent`, `beginConsent`, `approveConsent`, `denyConsent`, and `completeAuthorization` (single-use server-side handle, `__Host-` cookie, anti-framing headers, HTML-escaped client metadata)
- **PKCE & Audience Binding**: OAuth 2.1 Authorization Code + `S256` PKCE required for public clients; RFC 8707 `resource` audience strictly validated on every `/mcp` call; RFC 9207 `iss` included on authorization responses
- **Encrypted Props & Scoped RBAC**: Server-verified `{ userId, displayName, role, scopes }` are encrypted inside the OAuth token in `OAUTH_KV` and exposed to MCP tools via `getMcpAuthContext()?.props` — never trusted from prompt text or tool arguments

## Scopes & Tools (Least Privilege)

| Tool | Required OAuth Scope | Notes |
| --- | --- | --- |
| `whoami` | `portfolio:read` | Returns server-verified OAuth 2.1 identity, role, and scopes (never secrets) |
| `get_profile` | `portfolio:read` | Public bio, headline, CV URL, and social links |
| `search_portfolio` | `portfolio:read` | Edge semantic search via Workers AI (`bge-m3`) + Vectorize (`portfolio-rag`) |
| `list_projects` | `portfolio:read` | Filtered project list (max 20) |
| `get_experience` | `portfolio:read` | Work history and education |
| `get_rag_status` | `rag:diagnostics` | Conditionally registered **only** for tokens with `rag:diagnostics` (requires server-side constant-time `ADMIN_API_KEY` verification at `/authorize`) |

## Local Development

```bash
cd mcp-server
pnpm install
pnpm typecheck
pnpm dev
```

In local `wrangler dev`, Miniflare simulates `OAUTH_KV` automatically and the Worker resolves `ISSUER` / `MCP_SERVER_URL` to `http://localhost:<port>` on loopback hosts.

To test admin scope (`rag:diagnostics`) locally, create `mcp-server/.dev.vars`:

```bash
ADMIN_API_KEY=your-local-dev-secret
```

## Production Deploy

1. Create the KV namespace for OAuth grants/tokens and paste its `id` into `wrangler.jsonc`:

```bash
cd mcp-server
npx wrangler kv namespace create OAUTH_KV
```

2. (Optional) Upload the admin secret to unlock `rag:diagnostics`:

```bash
npx wrangler secret put ADMIN_API_KEY
```

3. Deploy the Worker:

```bash
pnpm deploy
```

4. Connect any OAuth 2.1-capable MCP client (e.g. MCP Inspector, Claude Desktop, Cursor) to:

```text
https://portfolio-mcp.<your-subdomain>.workers.dev/mcp
```

The client automatically follows the `401` `WWW-Authenticate` header → `/.well-known/oauth-protected-resource/mcp` → `/.well-known/oauth-authorization-server` → registers → opens `/authorize` consent in your browser → exchanges the PKCE code at `/oauth/token` → calls `/mcp` with the scoped Bearer token.
