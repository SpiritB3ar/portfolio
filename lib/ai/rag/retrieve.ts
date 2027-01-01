import {
    RAG_MAX_CONTEXT_CHARS,
    getRagMinScore,
    getRagTopK,
    isRagEnabled,
} from "./config";
import { embedTexts, getRagBindings } from "./vectorize";

/**
 * Semantic retrieval for the recruiter assistant (RAG).
 *
 * Returns the top-K profile chunks formatted for the system prompt, or `null`
 * when RAG is disabled, the bindings are missing (local dev), nothing clears
 * the score threshold, or the upstream call fails — callers then fall back to
 * the full static profile context so the chat never breaks.
 */

let warnedUnavailable = false;

function metadataString(meta: Record<string, unknown> | undefined, key: string): string {
    const value = meta?.[key];
    return typeof value === "string" ? value : "";
}

export async function retrieveProfileContext(query: string): Promise<string | null> {
    if (!isRagEnabled()) return null;

    const q = query.trim().slice(0, 2000);
    if (!q) return null;

    const bindings = await getRagBindings();
    if (!bindings) {
        if (!warnedUnavailable) {
            warnedUnavailable = true;
            console.warn("RAG unavailable (missing VECTORIZE/AI bindings); using static profile context");
        }
        return null;
    }

    try {
        const [vector] = await embedTexts(bindings.ai, [q]);
        if (!vector) return null;

        const minScore = getRagMinScore();
        const result = await bindings.vectorize.query(vector, {
            topK: getRagTopK(),
            returnMetadata: "all",
        });

        const matches = (result.matches ?? []).filter((match) => match.score >= minScore);
        const seen = new Set<string>();
        const blocks: string[] = [];
        for (const match of matches) {
            const text = metadataString(
                match.metadata as Record<string, unknown> | undefined,
                "text"
            ).trim();
            if (!text || seen.has(text)) continue;
            seen.add(text);
            blocks.push(text);
        }
        if (!blocks.length) return null;

        let context = blocks.join("\n\n---\n\n");
        if (context.length > RAG_MAX_CONTEXT_CHARS) {
            context = `${context.slice(0, RAG_MAX_CONTEXT_CHARS)}\n…(truncated)`;
        }
        return context;
    } catch (error) {
        console.warn("RAG retrieval failed; falling back to static profile context", error);
        return null;
    }
}
