import { getRagEmbeddingModel } from "./config";

/**
 * Thin wrappers around the Cloudflare `VECTORIZE` and `AI` bindings.
 * Server only — never import from client code.
 *
 * Bindings are resolved lazily through `getCloudflareContext()` so importing
 * this module is safe anywhere server-side; local `next dev` without the
 * bindings simply gets `null` and callers fall back to the static context.
 */

export interface RagBindings {
    vectorize: VectorizeIndex;
    ai: Ai;
}

export class RagUnavailableError extends Error {
    constructor(message = "Cloudflare Vectorize/AI bindings are not available") {
        super(message);
        this.name = "RagUnavailableError";
    }
}

export async function getRagBindings(): Promise<RagBindings | null> {
    try {
        // Lazy import: @opennextjs/cloudflare only resolves on Workers.
        const { getCloudflareContext } = await import("@opennextjs/cloudflare");
        const { env } = await getCloudflareContext();
        const bindings = env as unknown as { VECTORIZE?: VectorizeIndex; AI?: Ai };
        if (!bindings.VECTORIZE || !bindings.AI) return null;
        return { vectorize: bindings.VECTORIZE, ai: bindings.AI };
    } catch {
        return null;
    }
}

export async function requireRagBindings(): Promise<RagBindings> {
    const bindings = await getRagBindings();
    if (!bindings) throw new RagUnavailableError();
    return bindings;
}

/** Workers AI accepts a text array per call; keep batches small. */
const EMBED_BATCH_SIZE = 25;
/** Vectorize binding limit per upsert/delete call. */
const VECTOR_BATCH_SIZE = 1000;

export async function embedTexts(
    ai: Ai,
    texts: readonly string[],
    modelId: string = getRagEmbeddingModel()
): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
        const batch = texts.slice(i, i + EMBED_BATCH_SIZE);
        if (!batch.length) continue;
        const response = (await ai.run(modelId, { text: batch })) as unknown as {
            data?: number[][];
        };
        const data = response?.data;
        if (
            !Array.isArray(data) ||
            data.length !== batch.length ||
            data.some((values) => !Array.isArray(values))
        ) {
            throw new Error("Unexpected response from Workers AI embeddings");
        }
        vectors.push(...data);
    }
    return vectors;
}

export async function upsertVectors(
    index: VectorizeIndex,
    vectors: readonly VectorizeVector[]
): Promise<number> {
    let count = 0;
    for (let i = 0; i < vectors.length; i += VECTOR_BATCH_SIZE) {
        const batch = vectors.slice(i, i + VECTOR_BATCH_SIZE);
        if (!batch.length) continue;
        await index.upsert([...batch]);
        count += batch.length;
    }
    return count;
}

export async function deleteVectors(index: VectorizeIndex, ids: readonly string[]): Promise<number> {
    let count = 0;
    for (let i = 0; i < ids.length; i += VECTOR_BATCH_SIZE) {
        const batch = ids.slice(i, i + VECTOR_BATCH_SIZE);
        if (!batch.length) continue;
        await index.deleteByIds([...batch]);
        count += batch.length;
    }
    return count;
}
