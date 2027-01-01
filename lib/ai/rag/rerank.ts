import { getRagRerankModel } from "./config";

/**
 * Cross-encoder reranking through Workers AI (`@cf/baai/bge-reranker-base`).
 *
 * Vectorize returns nearest neighbours by embedding similarity, which is a
 * noisy proxy for relevance — especially for short or ambiguous recruiter
 * questions. The reranker scores each (query, chunk) pair directly so only the
 * best chunks reach the prompt. Scores are raw logits (can be negative); we
 * expose a sigmoid-normalized `relevance` in (0,1) for thresholding.
 */

export interface RerankScore {
    /** Index into the `texts` array passed to `rerankTexts`. */
    index: number;
    /** Raw score returned by the model (unbounded logit). */
    score: number;
    /** sigmoid(score) in (0, 1) — comparable across queries. */
    relevance: number;
}

const sigmoid = (value: number): number => {
    const clamped = Math.max(-60, Math.min(60, value));
    return 1 / (1 + Math.exp(-clamped));
};

export async function rerankTexts(
    ai: Ai,
    query: string,
    texts: readonly string[],
    modelId: string = getRagRerankModel()
): Promise<RerankScore[]> {
    if (!texts.length) return [];

    // `modelId` is a plain string on purpose: the generated workers-types
    // interface for this model is missing the required `query` field, so the
    // generic fallback overload is used instead.
    const response = (await ai.run(modelId, {
        query,
        contexts: texts.map((text) => ({ text })),
        top_k: texts.length,
    })) as unknown as { response?: { id?: unknown; score?: unknown }[] };

    const rows = response?.response;
    if (!Array.isArray(rows) || !rows.length) {
        throw new Error("Unexpected response from Workers AI reranker");
    }

    const results: RerankScore[] = [];
    const seen = new Set<number>();
    for (const row of rows) {
        const index = typeof row.id === "number" ? row.id : Number(row.id);
        const score = typeof row.score === "number" ? row.score : Number(row.score);
        if (!Number.isInteger(index) || index < 0 || index >= texts.length) continue;
        if (!Number.isFinite(score) || seen.has(index)) continue;
        seen.add(index);
        results.push({ index, score, relevance: sigmoid(score) });
    }

    if (!results.length) {
        throw new Error("Workers AI reranker returned no usable scores");
    }
    return results;
}
