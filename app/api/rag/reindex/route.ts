import { NextRequest } from "next/server";
import { fail, ok, serverError } from "@/lib/api";
import { getRagRefreshIntervalHours } from "@/lib/ai/rag/config";
import { reindexRag } from "@/lib/ai/rag/indexer";
import { getRagIndexState } from "@/lib/ai/rag/state";
import { RagUnavailableError } from "@/lib/ai/rag/vectorize";

/** Embedding + upsert of the whole profile can take a few seconds. */
export const maxDuration = 120;

const HOUR_MS = 60 * 60 * 1000;

/**
 * POST /api/rag/reindex — rebuilds the Vectorize index from Prisma.
 *
 * Auth: `x-api-key` against ADMIN_API_KEY (enforced by the root proxy.ts).
 * Query: `?ifDue=1` only runs when `RAG_REFRESH_INTERVAL_HOURS` elapsed since
 * the last successful run (used by the cron job); without it the reindex is
 * forced (manual ops trigger).
 */
export async function POST(request: NextRequest) {
    try {
        const ifDue = request.nextUrl.searchParams.get("ifDue") === "1";
        if (ifDue) {
            const intervalHours = getRagRefreshIntervalHours();
            const state = await getRagIndexState().catch(() => null);
            if (state?.lastRunAt) {
                const nextRunAt = new Date(state.lastRunAt).getTime() + intervalHours * HOUR_MS;
                if (Date.now() < nextRunAt) {
                    return ok({
                        ran: false,
                        reason: "not_due",
                        intervalHours,
                        lastRunAt: state.lastRunAt,
                        nextRunAt: new Date(nextRunAt).toISOString(),
                    });
                }
            }
        }

        const result = await reindexRag();
        return ok({ ran: true, ...result });
    } catch (error) {
        if (error instanceof RagUnavailableError) {
            return fail(503, "RAG index is not configured on this deployment.");
        }
        return serverError(error, "Failed to reindex RAG index");
    }
}
