// @ts-ignore `.open-next/worker.js` is generated at build time
import { default as handler } from "./.open-next/worker.js";

/**
 * Custom Cloudflare Worker entry (wrangler.jsonc `main`).
 *
 * Reuses the OpenNext-generated fetch handler and adds the `scheduled` handler
 * for the RAG refresh cron (`triggers.crons` = daily tick, 04:00 UTC). The
 * cron only pokes the app's own admin endpoint through the self service
 * binding: the route owns the interval gate (`RAG_REFRESH_INTERVAL_HOURS`
 * against `RagIndexState.lastRunAt`), Prisma/Vectorize access and the
 * OpenNext request context — none of which should be bundled into this entry.
 */

const REINDEX_URL = "https://dranzr.com/api/rag/reindex?ifDue=1";

async function refreshRag(env: CloudflareEnv): Promise<void> {
    const target = env.WORKER_SELF_REFERENCE;
    if (!target) {
        console.error("RAG cron: WORKER_SELF_REFERENCE binding is missing");
        return;
    }
    if (!env.ADMIN_API_KEY) {
        console.error("RAG cron: ADMIN_API_KEY is not configured on the worker");
        return;
    }
    try {
        const res = await target.fetch(REINDEX_URL, {
            method: "POST",
            headers: { "x-api-key": env.ADMIN_API_KEY },
        });
        const body = (await res.text()).slice(0, 300);
        if (res.ok) {
            console.log(`RAG cron: reindex endpoint responded ${res.status} ${body}`);
        } else {
            console.error(`RAG cron: reindex endpoint failed ${res.status} ${body}`);
        }
    } catch (error) {
        console.error("RAG cron: request failed", error);
    }
}

export default {
    fetch: handler.fetch,
    async scheduled(
        _controller: ScheduledController,
        env: CloudflareEnv,
        ctx: ExecutionContext
    ): Promise<void> {
        ctx.waitUntil(refreshRag(env));
    },
} satisfies ExportedHandler<CloudflareEnv>;

// Required exports when DO Queue / DO Tag Cache / cache purge are configured
// (mirrors the generated worker template).
// @ts-ignore `.open-next/worker.js` is generated at build time
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";
