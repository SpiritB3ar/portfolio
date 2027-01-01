import {
    RAG_MAX_CONTEXT_CHARS,
    getRagMinScore,
    getRagRecallK,
    getRagRerankMinScore,
    getRagRerankModel,
    getRagRerankRelativeCutoff,
    getRagTopK,
    isRagEnabled,
    isRagRerankEnabled,
} from "./config";
import { rerankTexts } from "./rerank";
import { embedTexts, getRagBindings } from "./vectorize";

/**
 * Semantic retrieval for the recruiter assistant (RAG).
 *
 * Two-stage pipeline:
 *   1. embed the query with `@cf/baai/bge-m3` and recall a wide candidate
 *      pool from Vectorize (`RAG_RECALL_K`),
 *   2. rerank those candidates with a Workers AI cross-encoder
 *      (`@cf/baai/bge-reranker-base`) and keep the top `RAG_TOP_K` chunks
 *      whose relevance clears `RAG_RERANK_MIN_SCORE`.
 *
 * Degrades gracefully: if reranking is disabled or the rerank call fails, the
 * vector-score ordering is used (still RAG). If retrieval itself yields
 * nothing, callers get `null` and fall back to the full static profile.
 */

export interface RetrievedChunk {
    id: string;
    docId: string;
    type: string;
    title: string;
    slug: string | null;
    text: string;
    vectorScore: number;
    rerankScore: number | null;
    rerankRelevance: number | null;
}

export interface RetrievalResult {
    /** Candidate pool recalled from Vectorize, before reranking/top-K. */
    candidates: RetrievedChunk[];
    /** Chunks selected for the prompt, best first. */
    chunks: RetrievedChunk[];
    rerankUsed: boolean;
    rerankError: string | null;
    /** Non-null when nothing usable was retrieved. */
    reason: string | null;
}

let warnedUnavailable = false;
let warnedRerankFailure = false;

function metadataString(meta: Record<string, unknown> | undefined, key: string): string {
    const value = meta?.[key];
    return typeof value === "string" ? value : "";
}

const emptyResult = (reason: string): RetrievalResult => ({
    candidates: [],
    chunks: [],
    rerankUsed: false,
    rerankError: null,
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

    const rerankEnabled = isRagRerankEnabled();
    const topK = getRagTopK();
    const recallK = rerankEnabled ? getRagRecallK() : topK;

    const [vector] = await embedTexts(bindings.ai, [q]);
    if (!vector) return emptyResult("embedding_failed");

    const minScore = getRagMinScore();
    const result = await bindings.vectorize.query(vector, {
        topK: recallK,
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
        candidates.push({
            id: match.id,
            docId: metadataString(meta, "docId"),
            type: metadataString(meta, "type"),
            title: metadataString(meta, "title"),
            slug: metadataString(meta, "slug") || null,
            text,
            vectorScore: match.score,
            rerankScore: null,
            rerankRelevance: null,
        });
    }
    candidates.sort((a, b) => b.vectorScore - a.vectorScore);
    if (!candidates.length) return emptyResult("no_matches");

    let selected: RetrievedChunk[];
    let rerankUsed = false;
    let rerankError: string | null = null;

    if (rerankEnabled && candidates.length > 1) {
        try {
            const scores = await rerankTexts(
                bindings.ai,
                q,
                candidates.map((c) => c.text)
            );
            const byIndex = new Map(scores.map((s) => [s.index, s]));
            for (let index = 0; index < candidates.length; index++) {
                const candidate = candidates[index];
                const score = byIndex.get(index);
                if (!score) continue;
                candidate.rerankScore = score.score;
                candidate.rerankRelevance = score.relevance;
            }
            // Filter at max(absolute floor, topRelevance * relative cutoff):
            // the reranker's calibrated probabilities are small in absolute
            // terms, but the gap between relevant and noise chunks is large.
            const scored = candidates.filter((c) => c.rerankScore !== null);
            let topRelevance = 0;
            for (const c of scored) {
                topRelevance = Math.max(topRelevance, c.rerankRelevance ?? 0);
            }
            const threshold = Math.max(
                getRagRerankMinScore(),
                topRelevance * getRagRerankRelativeCutoff()
            );
            selected = scored
                .filter((c) => (c.rerankRelevance ?? 0) >= threshold)
                .sort((a, b) => (b.rerankScore ?? -Infinity) - (a.rerankScore ?? -Infinity))
                .slice(0, topK);
            rerankUsed = true;
        } catch (error) {
            rerankError = error instanceof Error ? error.message : String(error);
            if (!warnedRerankFailure) {
                warnedRerankFailure = true;
                console.warn("RAG rerank failed; falling back to vector order", error);
            }
            selected = candidates.slice(0, topK);
        }
    } else {
        selected = candidates.slice(0, topK);
    }

    return {
        candidates,
        chunks: selected,
        rerankUsed,
        rerankError,
        reason: selected.length ? null : "below_threshold",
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
        rerankEnabled: isRagRerankEnabled(),
        rerankModel: getRagRerankModel(),
        rerankMinScore: getRagRerankMinScore(),
        rerankRelativeCutoff: getRagRerankRelativeCutoff(),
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
