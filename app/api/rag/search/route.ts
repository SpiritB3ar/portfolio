import { NextRequest } from "next/server";
import { fail, ok, serverError } from "@/lib/api";
import {
    formatRetrievedContext,
    getRetrievalConfig,
    runRetrieval,
} from "@/lib/ai/rag/retrieve";
import { getRagBindings } from "@/lib/ai/rag/vectorize";

/**
 * GET /api/rag/search?q=... — admin-only retrieval diagnostics.
 *
 * Runs the exact pipeline used by the assistant (embed → Vectorize recall →
 * rerank → top-K) and returns the candidate scores so thresholds can be tuned
 * against real questions. GETs bypass the root proxy, so the admin key is
 * checked here directly. Does not return full chunk texts, only metadata and
 * a short preview.
 */
export async function GET(request: NextRequest) {
    const apiKey = request.headers.get("x-api-key");
    const adminKey = process.env.ADMIN_API_KEY;
    if (!adminKey || !apiKey || apiKey !== adminKey) {
        return fail(401, "Unauthorized");
    }

    const q = request.nextUrl.searchParams.get("q")?.trim();
    if (!q) {
        return fail(400, "Missing q query parameter");
    }

    try {
        const bindings = await getRagBindings();
        if (!bindings) {
            return fail(503, "RAG index is not configured on this deployment.");
        }

        const result = await runRetrieval(q);
        const context = formatRetrievedContext(result.chunks);
        const selectedIds = new Set(result.chunks.map((c) => c.id));

        return ok({
            query: q,
            config: getRetrievalConfig(),
            rerankUsed: result.rerankUsed,
            rerankError: result.rerankError,
            reason: result.reason,
            contextChars: context?.length ?? 0,
            candidates: result.candidates.map((c) => ({
                id: c.id,
                type: c.type,
                title: c.title,
                vectorScore: Number(c.vectorScore.toFixed(4)),
                rerankScore: c.rerankScore === null ? null : Number(c.rerankScore.toFixed(4)),
                rerankRelevance:
                    c.rerankRelevance === null ? null : Number(c.rerankRelevance.toFixed(4)),
                selected: selectedIds.has(c.id),
                preview: c.text.slice(0, 140),
            })),
        });
    } catch (error) {
        return serverError(error, "Failed to run RAG retrieval");
    }
}
