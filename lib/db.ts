import { after } from "next/server";
import mongo from "@prisma/orm-mongo/runtime";
import type { Contract } from "../prisma/contract";
import contractJson from "../prisma/contract.json" with { type: "json" };

function createClient() {
    return mongo<Contract>({
        contractJson,
        url: process.env.DATABASE_URL!,
    });
}

type MongoClient = ReturnType<typeof createClient>;

// Classic HMR singleton for Node.js (dev, build, CLI scripts).
declare global {
    var __mongoClient: MongoClient | undefined;
}

// Per-request client map for Cloudflare Workers (`workerd`).
// OpenNext creates a fresh `{ env, ctx, cf }` object per HTTP request in
// `AsyncLocalStorage` exposed via `Symbol.for("__cloudflare-context__")`.
// Sharing a single MongoClient across requests in `workerd` causes intermittent
// Error 1101 / 500 crashes because Cloudflare invalidates TCP sockets when the
// originating request ends. Scoping one client per request context eliminates
// cross-request socket reuse while still sharing one connection across all
// queries within the same request.
const CF_CONTEXT_SYMBOL = Symbol.for("__cloudflare-context__");
const requestClients = new WeakMap<object, MongoClient>();

function isWorkerdRuntime(): boolean {
    return typeof (globalThis as Record<string, unknown>).WebSocketPair !== "undefined";
}

function getWorkerdRequestKey(): object | undefined {
    if (!isWorkerdRuntime()) return undefined;
    const store = (globalThis as Record<symbol, unknown>)[CF_CONTEXT_SYMBOL];
    return store && typeof store === "object" ? store : undefined;
}

function getClient(): MongoClient {
    const reqKey = getWorkerdRequestKey();
    if (reqKey) {
        let client = requestClients.get(reqKey);
        if (!client) {
            client = createClient();
            requestClients.set(reqKey, client);
            const clientToClose = client;
            try {
                after(() => clientToClose.close().catch(() => {}));
            } catch {
                // Outside Next.js request lifecycle (e.g. cron/custom fetch).
            }
        }
        return client;
    }

    if (!globalThis.__mongoClient) {
        globalThis.__mongoClient = createClient();
    }
    return globalThis.__mongoClient;
}

const db = new Proxy({} as MongoClient, {
    get(_target, prop, receiver) {
        const client = getClient();
        const value = Reflect.get(client, prop, receiver);
        return typeof value === "function" ? value.bind(client) : value;
    },
});

export default db;
