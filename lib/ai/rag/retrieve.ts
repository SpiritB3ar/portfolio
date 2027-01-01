import {
    RAG_MAX_CONTEXT_CHARS,
    getRagLexicalWeight,
    getRagMinScore,
    getRagRecallK,
    getRagRelativeCutoff,
    getRagTopK,
    isRagEnabled,
} from "./config";
import { lexicalScore } from "./lexical";
import { embedTexts, getRagBindings } from "./vectorize";

/**
 * Hybrid retrieval for the recruiter assistant (RAG).
 *
 *   1. Embed the query with `@cf/baai/bge-m3` and recall a wide candidate
 *      pool from Vectorize (`RAG_RECALL_K`, cosine >= `RAG_MIN_SCORE`).
 *   2. Re-rank those candidates with a deterministic lexical boost computed
 *      from the stored metadata (`type`, `title`, `slug`, `text`):
 *      `finalScore = vectorScore + lexicalWeight * lexicalScore`. This keeps
 *      the multilingual semantic recall while lifting chunks that literally
 *      mention what the recruiter asked for.
 *   3. Keep the top `RAG_TOP_K` chunks whose final score is at least
 *      `topFinalScore * RAG_RELATIVE_CUTOFF`, so a clearly dominant answer
 *      (e.g. contact links) is not diluted by loosely related chunks.
 *
 * Why not a cross-encoder reranker: Workers AI's only reranker
 * (`@cf/baai/bge-reranker-base`) is trained for English/Chinese and degraded
 * ranking on this mostly-Spanish profile, while adding cost and latency. The
 * lexical stage costs nothing and works for both languages.
 *
 * Degrades gracefully: if retrieval yields nothing or fails, callers get
 * `null` and fall back to the full static profile context.
 */

export interface RetrievedChunk {
    id: string;
    docId: string;
    type: string;
    title: string;
    slug: string | null;
    text: string;
    vectorScore: number;
    lexicalScore: number;
    finalScore: number;
}

export interface RetrievalResult {
    /** Candidate pool recalled from Vectorize, best final score first. */
    candidates: RetrievedChunk[];
    /** Chunks selected for the prompt, best first. */
    chunks: RetrievedChunk[];
    /** Non-null when nothing usable was retrieved. */
    reason: string | null;
}

let warnedUnavailable = false;

function metadataString(meta: Record<string, unknown> | undefined, key: string): string {
    const value = meta?.[key];
    return typeof value === "string" ? value : "";
}

const emptyResult = (reason: string): RetrievalResult => ({
    candidates: [],
    chunks: [],
    reason,
});

/**
 * Runs the retrieval pipeline and returns diagnostics. Throws only when the
 * embedding or Vectorize call fails; `retrieveProfileContext` swallows that
 * and falls back to the static context.
 */
export async function runRetrieval(rawQuery: string): Promise<RetrievalResult> {
    if (!isRagEnabled()) return emptyResult("disabled");

    const q = rawQuery.trim().slice(0, 2000);
    if (!q) return emptyResult("empty_query");

    const bindings = await getRagBindings();
    if (!bindings) {
        if (!warnedUnavailable) {
            warnedUnavailable = true;
            console.warn(
                "RAG unavailable (missing VECTORIZE/AI bindings); using static profile context"
            );
        }
        return emptyResult("bindings_unavailable");
    }

    const topK = getRagTopK();
    const lexicalWeight = getRagLexicalWeight();

    const [vector] = await embedTexts(bindings.ai, [q]);
    if (!vector) return emptyResult("embedding_failed");

    const minScore = getRagMinScore();
    const result = await bindings.vectorize.query(vector, {
        topK: getRagRecallK(),
        returnMetadata: "all",
    });

    const seenText = new Set<string>();
    const candidates: RetrievedChunk[] = [];
    for (const match of result.matches ?? []) {
        if (match.score < minScore) continue;
        const meta = match.metadata as Record<string, unknown> | undefined;
        const text = metadataString(meta, "text").trim();
        if (!text || seenText.has(text)) continue;
        seenText.add(text);
        const chunk = {
            type: metadataString(meta, "type"),
            title: metadataString(meta, "title"),
            slug: metadataString(meta, "slug") || null,
            text,
        };
        const lexical = lexicalScore(q, chunk);
        candidates.push({
            id: match.id,
            docId: metadataString(meta, "docId"),
            ...chunk,
            vectorScore: match.score,
            lexicalScore: lexical,
            finalScore: match.score + lexicalWeight * lexical,
        });
    }
    candidates.sort((a, b) => b.finalScore - a.finalScore);
    if (!candidates.length) return emptyResult("no_matches");

    const cutoff = candidates[0].finalScore * getRagRelativeCutoff();
    const chunks = candidates
        .filter((c) => c.finalScore >= cutoff)
        .slice(0, topK);

    return {
        candidates,
        chunks,
        reason: chunks.length ? null : "below_threshold",
    };
}

/** Formats selected chunks as the prompt context block. */
export function formatRetrievedContext(chunks: readonly RetrievedChunk[]): string | null {
    if (!chunks.length) return null;
    let context = chunks.map((c) => c.text).join("\n\n---\n\n");
    if (context.length > RAG_MAX_CONTEXT_CHARS) {
        context = `${context.slice(0, RAG_MAX_CONTEXT_CHARS)}\n…(truncated)`;
    }
    return context;
}

/** Retrieval configuration echoed by the admin diagnostics endpoints. */
export function getRetrievalConfig() {
    return {
        topK: getRagTopK(),
        minScore: getRagMinScore(),
        recallK: getRagRecallK(),
        lexicalWeight: getRagLexicalWeight(),
        relativeCutoff: getRagRelativeCutoff(),
    };
}

/** Context for the system prompt, or `null` to fall back to the static profile. */
export async function retrieveProfileContext(query: string): Promise<string | null> {
    try {
        const result = await runRetrieval(query);
        if (!result.chunks.length) return null;
        return formatRetrievedContext(result.chunks);
    } catch (error) {
        console.warn("RAG retrieval failed; falling back to static profile context", error);
        return null;
    }
}
