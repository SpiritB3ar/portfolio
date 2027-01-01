import { McpServer } from "@modelcontextprotocol/server";
import { getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import type { PortfolioAuthProps } from "./auth";

/**
 * Portfolio MCP Server tool definitions built with the official Cloudflare
 * Agents SDK (`agents/mcp/server`) and MCP SDK v2 (`@modelcontextprotocol/server`).
 *
 * Identity and scopes come strictly from `getMcpAuthContext()?.props` —
 * populated by `@cloudflare/workers-oauth-provider`'s `OAuthResourceServer`
 * after validating the OAuth 2.1 bearer token and its RFC 8707 audience.
 * Tool arguments and prompts are NEVER trusted for authorization.
 */

export interface PortfolioToolEnv {
    AI: Ai;
    VECTORIZE: VectorizeIndex;
    PORTFOLIO_API_BASE?: string;
    RAG_EMBEDDING_MODEL?: string;
    ADMIN_API_KEY?: string;
}

const DEFAULT_API_BASE = "https://dranzr.com";
const DEFAULT_EMBEDDING_MODEL = "@cf/baai/bge-m3";
const FETCH_TIMEOUT_MS = 8000;
const PUBLIC_CACHE_TTL_MS = 60_000;

const publicJsonCache = new Map<string, { value: unknown; expiresAt: number }>();

async function fetchJson<T>(url: string, headers?: Record<string, string>): Promise<T> {
    const isCacheable = !headers || Object.keys(headers).length === 0;
    if (isCacheable) {
        const cached = publicJsonCache.get(url);
        if (cached && cached.expiresAt > Date.now()) {
            return cached.value as T;
        }
    }

    let lastStatus = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetch(url, {
            headers: {
                Accept: "application/json",
                "User-Agent": "dranzr-portfolio-mcp/2.0",
                ...headers,
            },
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (res.ok) {
            const data = (await res.json()) as T;
            if (isCacheable) {
                publicJsonCache.set(url, { value: data, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS });
            }
            return data;
        }
        lastStatus = res.status;
        if (res.status < 500 || attempt === 2) break;
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
    throw new Error(`Upstream ${lastStatus} for ${new URL(url).pathname}`);
}

function getVerifiedProps(): PortfolioAuthProps {
    const props = getMcpAuthContext()?.props as PortfolioAuthProps | undefined;
    if (!props || typeof props.userId !== "string" || !Array.isArray(props.scopes)) {
        throw new Error("Missing verified OAuth 2.1 authentication context");
    }
    return props;
}

function auditToolCall(
    tool: string,
    props: PortfolioAuthProps,
    startedAt: number,
    ok: boolean
) {
    console.info(
        JSON.stringify({
            event: "mcp_tool_call",
            tool,
            userId: props.userId,
            role: props.role,
            scopes: props.scopes,
            authMethod: "oauth2.1",
            ok,
            durationMs: Date.now() - startedAt,
        })
    );
}

function jsonTextResult(data: unknown) {
    return {
        content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    };
}

/**
 * Per-request stateless MCP server factory.
 * Only registers privileged tools when the caller's validated OAuth 2.1 token
 * carries the required scope (least privilege by construction).
 */
export function createPortfolioMcpServer(env: PortfolioToolEnv): McpServer {
    const props = getVerifiedProps();
    const apiBase = (env.PORTFOLIO_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, "");
    const embeddingModel = env.RAG_EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODEL;

    const server = new McpServer({
        name: "dranzr-portfolio-mcp",
        version: "2.0.0",
    });

    const readOnlyAnnotations = {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
    } as const;

    // ── Tool 1: whoami (proves server-side OAuth 2.1 identity & scopes) ─────
    server.registerTool(
        "whoami",
        {
            description:
                "Returns the authenticated caller's server-verified OAuth 2.1 identity, role, and granted scopes (never secrets or tokens).",
            inputSchema: z.strictObject({}),
            annotations: readOnlyAnnotations,
        },
        async () => {
            const t0 = Date.now();
            const current = getVerifiedProps();
            const payload = {
                userId: current.userId,
                displayName: current.displayName,
                role: current.role,
                scopes: current.scopes,
                authMethod: "oauth2.1",
            };
            auditToolCall("whoami", current, t0, true);
            return jsonTextResult(payload);
        }
    );

    // ── Tool 2: get_profile (portfolio:read) ────────────────────────────────
    server.registerTool(
        "get_profile",
        {
            description:
                "Returns the developer's professional summary, bio paragraphs, CV URL, and public contact links (read-only).",
            inputSchema: z.strictObject({}),
            annotations: readOnlyAnnotations,
        },
        async () => {
            const t0 = Date.now();
            const current = getVerifiedProps();
            try {
                const [home, about, socials] = await Promise.all([
                    fetchJson<Record<string, unknown> | null>(`${apiBase}/api/user-details`).catch(() => null),
                    fetchJson<Array<{ paragraph?: string }>>(`${apiBase}/api/about-me`).catch(() => []),
                    fetchJson<Array<{ name?: string; link?: string }>>(`${apiBase}/api/user-social-links`).catch(() => []),
                ]);
                const payload = {
                    name: home?.welcomeTitle ?? "Ronald Cardenas",
                    headline: home?.welcomeNote ?? null,
                    summary: home?.welcomeDescription ?? null,
                    cvUrl: home?.cvFile ?? null,
                    about: about.map((a) => a.paragraph).filter(Boolean),
                    links: socials.map((s) => ({ name: s.name, url: s.link })),
                };
                auditToolCall("get_profile", current, t0, true);
                return jsonTextResult(payload);
            } catch (error) {
                auditToolCall("get_profile", current, t0, false);
                return {
                    content: [
                        {
                            type: "text" as const,
                            text: `Could not load profile: ${error instanceof Error ? error.message : "unknown error"}`,
                        },
                    ],
                    isError: true,
                };
            }
        }
    );

    // ── Tool 3: search_portfolio (edge-native Cloudflare AI + Vectorize) ────
    server.registerTool(
        "search_portfolio",
        {
            description:
                "Searches the portfolio using Cloudflare Workers AI (bge-m3 embeddings) and Cloudflare Vectorize (cosine similarity), returning top grounded excerpts with scores.",
            inputSchema: z.strictObject({
                query: z
                    .string()
                    .trim()
                    .min(2, "query must be at least 2 characters")
                    .max(500, "query must be at most 500 characters"),
                topK: z.number().int().min(1).max(10).optional(),
            }),
            annotations: readOnlyAnnotations,
        },
        async ({ query, topK }) => {
            const t0 = Date.now();
            const current = getVerifiedProps();
            try {
                const embedRes = (await env.AI.run(
                    embeddingModel as Parameters<Ai["run"]>[0],
                    { text: [query] } as Parameters<Ai["run"]>[1]
                )) as { data?: number[][] };
                const vector = embedRes?.data?.[0];
                if (!Array.isArray(vector)) {
                    throw new Error("Embedding model returned no vector");
                }

                const matches = await env.VECTORIZE.query(vector, {
                    topK: topK ?? 6,
                    returnMetadata: "all",
                });

                const chunks = (matches.matches ?? [])
                    .filter((m) => m.score >= 0.35)
                    .map((m) => {
                        const meta = (m.metadata ?? {}) as Record<string, unknown>;
                        return {
                            id: m.id,
                            type: typeof meta.type === "string" ? meta.type : "",
                            title: typeof meta.title === "string" ? meta.title : "",
                            slug: typeof meta.slug === "string" ? meta.slug : null,
                            cosineScore: Number(m.score.toFixed(4)),
                            text: typeof meta.text === "string" ? meta.text : "",
                        };
                    });

                auditToolCall("search_portfolio", current, t0, true);
                return jsonTextResult({ query, embeddingModel, count: chunks.length, chunks });
            } catch (error) {
                auditToolCall("search_portfolio", current, t0, false);
                return {
                    content: [
                        {
                            type: "text" as const,
                            text: `Vector search failed: ${error instanceof Error ? error.message : "unknown error"}`,
                        },
                    ],
                    isError: true,
                };
            }
        }
    );

    // ── Tool 4: list_projects (bounded read-only filter) ────────────────────
    server.registerTool(
        "list_projects",
        {
            description:
                "Lists published portfolio projects with optional category or technology filters (read-only, max 20).",
            inputSchema: z.strictObject({
                category: z.string().trim().max(60).optional(),
                technology: z.string().trim().max(60).optional(),
                limit: z.number().int().min(1).max(20).optional(),
            }),
            annotations: readOnlyAnnotations,
        },
        async ({ category, technology, limit }) => {
            const t0 = Date.now();
            const current = getVerifiedProps();
            try {
                const projects = await fetchJson<
                    Array<{
                        slug: string;
                        title: string;
                        category?: string | null;
                        description?: string | null;
                        technologies?: string[];
                        tools?: Array<{ name: string }>;
                        metrics?: Array<{ value: string; label: string }>;
                        githubUrl?: string | null;
                        liveUrl?: string | null;
                    }>
                >(`${apiBase}/api/projects`);

                const cat = category?.toLowerCase();
                const tech = technology?.toLowerCase();
                const filtered = projects
                    .filter((p) => {
                        if (cat && !(p.category ?? "").toLowerCase().includes(cat)) return false;
                        if (tech) {
                            const allTechs = [
                                ...(p.technologies ?? []),
                                ...(p.tools ?? []).map((t) => t.name),
                            ];
                            if (!allTechs.some((t) => t.toLowerCase().includes(tech))) return false;
                        }
                        return true;
                    })
                    .slice(0, limit ?? 10)
                    .map((p) => ({
                        slug: p.slug,
                        title: p.title,
                        category: p.category,
                        description: p.description,
                        technologies: p.technologies,
                        metrics: p.metrics,
                        url: `${apiBase}/projects/${p.slug}`,
                        githubUrl: p.githubUrl,
                        liveUrl: p.liveUrl,
                    }));

                auditToolCall("list_projects", current, t0, true);
                return jsonTextResult({ total: filtered.length, projects: filtered });
            } catch (error) {
                auditToolCall("list_projects", current, t0, false);
                return {
                    content: [
                        {
                            type: "text" as const,
                            text: `Could not list projects: ${error instanceof Error ? error.message : "unknown error"}`,
                        },
                    ],
                    isError: true,
                };
            }
        }
    );

    // ── Tool 5: get_experience (structured timeline) ────────────────────────
    server.registerTool(
        "get_experience",
        {
            description:
                "Returns work experience and academic education in reverse chronological order (read-only).",
            inputSchema: z.strictObject({}),
            annotations: readOnlyAnnotations,
        },
        async () => {
            const t0 = Date.now();
            const current = getVerifiedProps();
            try {
                const [experiences, educations] = await Promise.all([
                    fetchJson<
                        Array<{
                            title: string;
                            company?: string | null;
                            name?: string | null;
                            location?: string | null;
                            startDate?: string;
                            endDate?: string | null;
                            description?: string | null;
                            technologies?: string[];
                        }>
                    >(`${apiBase}/api/experiences`),
                    fetchJson<
                        Array<{
                            institution: string;
                            degree: string;
                            field: string;
                            startDate?: string;
                            endDate?: string | null;
                        }>
                    >(`${apiBase}/api/educations`),
                ]);

                auditToolCall("get_experience", current, t0, true);
                return jsonTextResult({
                    experiences: experiences.map((e) => ({
                        role: e.title,
                        company: e.company || e.name || null,
                        location: e.location,
                        startDate: e.startDate?.slice(0, 7) ?? null,
                        endDate: e.endDate ? e.endDate.slice(0, 7) : "present",
                        description: e.description,
                        technologies: e.technologies ?? [],
                    })),
                    education: educations.map((ed) => ({
                        institution: ed.institution,
                        degree: ed.degree,
                        field: ed.field,
                        startDate: ed.startDate?.slice(0, 7) ?? null,
                        endDate: ed.endDate ? ed.endDate.slice(0, 7) : "present",
                    })),
                });
            } catch (error) {
                auditToolCall("get_experience", current, t0, false);
                return {
                    content: [
                        {
                            type: "text" as const,
                            text: `Could not load experience: ${error instanceof Error ? error.message : "unknown error"}`,
                        },
                    ],
                    isError: true,
                };
            }
        }
    );

    // ── Tool 6: get_rag_status (rag:diagnostics OAuth scope ONLY) ───────────
    // Conditionally registered: clients without `rag:diagnostics` never see it.
    if (props.scopes.includes("rag:diagnostics") && env.ADMIN_API_KEY) {
        server.registerTool(
            "get_rag_status",
            {
                description:
                    "Admin-only diagnostics tool (requires OAuth scope rag:diagnostics): returns Vectorize RAG index health, document/chunk counts, embedding model, and refresh schedule.",
                inputSchema: z.strictObject({}),
                annotations: readOnlyAnnotations,
            },
            async () => {
                const t0 = Date.now();
                const current = getVerifiedProps();
                if (!current.scopes.includes("rag:diagnostics")) {
                    auditToolCall("get_rag_status", current, t0, false);
                    return {
                        content: [
                            {
                                type: "text" as const,
                                text: "Permission denied: requires OAuth scope rag:diagnostics",
                            },
                        ],
                        isError: true,
                    };
                }
                try {
                    const status = await fetchJson<Record<string, unknown>>(
                        `${apiBase}/api/rag/status`,
                        { "x-api-key": env.ADMIN_API_KEY ?? "" }
                    );
                    auditToolCall("get_rag_status", current, t0, true);
                    return jsonTextResult(status);
                } catch (error) {
                    auditToolCall("get_rag_status", current, t0, false);
                    return {
                        content: [
                            {
                                type: "text" as const,
                                text: `Could not load RAG status: ${error instanceof Error ? error.message : "unknown error"}`,
                            },
                        ],
                        isError: true,
                    };
                }
            }
        );
    }

    return server;
}
