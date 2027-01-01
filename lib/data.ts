import db from "./db";
import { attachTools, normalizeMetrics, withId, withIds } from "./mongo-util";

/**
 * Short-lived isolate read cache + in-flight promise deduplication for public
 * portfolio reads.
 *
 * Why: On Cloudflare Workers Free tier (10ms CPU limit), running a fresh
 * MongoDB Atlas TLS + SCRAM-SHA-256 handshake on every SSR navigation and
 * Next.js `<Link>` prefetch triggers intermittent Error 1102 ("Worker exceeded
 * resource limits"). Caching immutable-between-edits public reads for 5 min
 * (and invalidating on any `/admin` mutation via `clearPortfolioDataCache()`)
 * drops warm SSR latency to <5ms and eliminates MongoDB CPU spikes.
 */
const DATA_CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry<T> {
    value: T;
    expiresAt: number;
}

const readCache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

export function clearPortfolioDataCache(): void {
    readCache.clear();
}

async function cachedRead<T>(key: string, loader: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const hit = readCache.get(key);
    if (hit && hit.expiresAt > now) {
        return hit.value as T;
    }

    const pending = inFlight.get(key);
    if (pending) {
        return pending as Promise<T>;
    }

    const promise = loader()
        .then((value) => {
            readCache.set(key, { value, expiresAt: Date.now() + DATA_CACHE_TTL_MS });
            return value;
        })
        .finally(() => {
            inFlight.delete(key);
        });

    inFlight.set(key, promise);
    return promise;
}

export const getHomeData = () =>
    cachedRead("homeData", async () => {
        const row = (await db.orm.UserDetail.all()).at(0) ?? null;
        return row ? withId(row) : null;
    });

export const getSocialLinks = () =>
    cachedRead("socialLinks", async () => withIds(await db.orm.UserSocialLinks.all()));

export const getProjects = () =>
    cachedRead("projects", async () => {
        const projects = await db.orm.Project.include("metrics").orderBy({ publishedAt: -1 }).all();
        const withTools = await attachTools(projects);
        return withTools.map((p) => ({ ...p, metrics: normalizeMetrics(p.metrics) }));
    });

export const getProjectBySlug = async (slug: string) => {
    // Reuse the already-cached projects list when available (zero extra DB round-trip).
    const projects = await getProjects();
    return projects.find((p) => p.slug === slug) ?? null;
};

/** Siblings ordered newest-first, used for prev/next navigation on the detail page. */
export const getProjectNav = async (slug: string) => {
    const projects = await getProjects();
    const index = projects.findIndex((p) => p.slug === slug);
    if (index === -1) return { prev: null, next: null };
    return {
        prev: projects[index + 1] ? { slug: projects[index + 1].slug, title: projects[index + 1].title } : null,
        next: projects[index - 1] ? { slug: projects[index - 1].slug, title: projects[index - 1].title } : null,
    };
};

export const getAboutParagraphs = () =>
    cachedRead("aboutParagraphs", async () =>
        withIds(await db.orm.AboutContent.orderBy({ createdAt: 1 }).all())
    );

export const getSkillCategories = () =>
    cachedRead("skillCategories", async () => {
        const cats = await db.orm.SkillCategory.include("skills").orderBy({ order: 1 }).all();
        return cats.map((c) => ({
            ...withId(c),
            skills: withIds([...c.skills].sort((a, b) => a.order - b.order)),
        }));
    });

export const getExperiences = () =>
    cachedRead("experiences", async () => {
        const exps = await db.orm.Experience.include("inputs").orderBy({ startDate: -1 }).all();
        return exps.map((e) => ({ ...withId(e), inputs: withIds(e.inputs) }));
    });

export const getEducations = () =>
    cachedRead("educations", async () =>
        withIds(await db.orm.Education.orderBy({ startDate: -1 }).all())
    );
