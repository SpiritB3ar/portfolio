import db from "@/lib/db";
import { attachTools } from "@/lib/mongo-util";

/**
 * Single source of truth for the assistant's profile knowledge.
 *
 * `buildRagDocuments()` reads the profile from Prisma (server only) and turns
 * every entity into a self-contained text document. The same documents feed:
 *   - the Vectorize index (chunked + embedded by `buildRagChunks`), and
 *   - the static fallback context (`renderStaticContext`) used when RAG is
 *     disabled or unavailable, so both paths never drift apart.
 */

export type RagDocType =
    | "profile"
    | "about"
    | "experience"
    | "project"
    | "skills"
    | "education"
    | "contact";

export interface RagDocument {
    /** Stable logical id, e.g. `project:<_id>`. */
    id: string;
    type: RagDocType;
    title: string;
    text: string;
    slug?: string;
}

export interface RagChunk {
    /** Vector id (<= 64 bytes), e.g. `project:<_id>:1`. */
    id: string;
    docId: string;
    type: RagDocType;
    title: string;
    /** Public slug of the source entity (project, experience, ...), if any. */
    slug?: string;
    /** Header + body: what gets embedded AND stored in metadata for retrieval. */
    text: string;
}

/** Target size of a chunk body. Small enough for precise retrieval, well
 *  under Vectorize's 10 KiB metadata limit. */
const MAX_CHUNK_CHARS = 1200;
/** Trailing context carried into the next chunk when a long document splits,
 *  so ideas crossing a chunk boundary are not lost during retrieval. */
const CHUNK_OVERLAP_CHARS = 150;

const clean = (value: string | null | undefined): string => (value ?? "").trim();

const fmtDate = (value: Date | null | undefined): string => {
    if (!value) return "present";
    try {
        return new Date(value).toISOString().slice(0, 7); // YYYY-MM
    } catch {
        return "present";
    }
};

export async function buildRagDocuments(): Promise<RagDocument[]> {
    const [user, about, experiences, projects, skillCats, educations, socials] = await Promise.all([
        (async () => (await db.orm.UserDetail.all()).at(0) ?? null)().catch(() => null),
        (async () => db.orm.AboutContent.orderBy({ createdAt: 1 }).all())().catch(() => []),
        (async () => db.orm.Experience.include("inputs").orderBy({ startDate: -1 }).all())().catch(() => []),
        (async () =>
            attachTools(
                await db.orm.Project.include("metrics").orderBy({ createdAt: -1 }).limit(20).all()
            ))().catch(() => []),
        (async () => db.orm.SkillCategory.include("skills").orderBy({ order: 1 }).all())().catch(() => []),
        (async () => db.orm.Education.orderBy({ order: 1 }).all())().catch(() => []),
        (async () => db.orm.UserSocialLinks.all())().catch(() => []),
    ]);

    const docs: RagDocument[] = [];

    if (user) {
        const lines = [clean(user.welcomeTitle), clean(user.welcomeNote), clean(user.welcomeDescription)]
            .filter(Boolean)
            .join("\n");
        const text = [lines, user.cvFile ? `CV: ${clean(user.cvFile)}` : ""].filter(Boolean).join("\n");
        if (text) docs.push({ id: "profile", type: "profile", title: "Profile", text });
    }

    const aboutText = about.map((a) => clean(a.paragraph)).filter(Boolean).join("\n\n");
    if (aboutText) {
        docs.push({ id: "about", type: "about", title: "About", text: aboutText });
    }

    for (const e of experiences) {
        const title = `${clean(e.title)}${e.company ? ` @ ${clean(e.company)}` : ""}`;
        const lines = [
            `Experience: ${title}`,
            e.location ? `Location: ${clean(e.location)}` : "",
            `Period: ${fmtDate(e.startDate)} → ${fmtDate(e.endDate)}`,
            clean(e.description),
            e.technologies?.length ? `Technologies: ${[...e.technologies].join(", ")}` : "",
            e.inputs?.length
                ? `Highlights:\n${[...e.inputs].map((i) => `- ${clean(i.content)}`).join("\n")}`
                : "",
        ].filter(Boolean);
        docs.push({
            id: `experience:${e._id}`,
            type: "experience",
            title,
            text: lines.join("\n"),
            slug: e.slug,
        });
    }

    for (const p of projects) {
        const metrics = [...(p.metrics ?? [])]
            .sort((a, b) => a.order - b.order)
            .map((m) => `- ${clean(m.value)} ${clean(m.label)}`);
        const links = [
            p.liveUrl ? `live:${clean(p.liveUrl)}` : "",
            p.githubUrl ? `gh:${clean(p.githubUrl)}` : "",
            p.link ? `link:${clean(p.link)}` : "",
        ].filter(Boolean);
        const lines = [
            `Project: ${clean(p.title)}`,
            p.category ? `Category: ${clean(p.category)}` : "",
            `Description: ${clean(p.description)}`,
            p.about ? `About: ${clean(p.about)}` : "",
            p.content ? `Details: ${clean(p.content)}` : "",
            p.technologies?.length ? `Technologies: ${[...p.technologies].join(", ")}` : "",
            p.tools?.length
                ? `Tools: ${p.tools
                      .map((t) => `${clean(t.name)}${t.description ? ` (${clean(t.description)})` : ""}`)
                      .join(", ")}`
                : "",
            metrics.length ? `Metrics:\n${metrics.join("\n")}` : "",
            links.length ? `Links: ${links.join(" ")}` : "",
            p.publishedAt ? `Published: ${fmtDate(p.publishedAt)}` : "",
        ].filter(Boolean);
        docs.push({
            id: `project:${p.id}`,
            type: "project",
            title: clean(p.title),
            text: lines.join("\n"),
            slug: p.slug,
        });
    }

    for (const category of skillCats) {
        const skills = [...(category.skills ?? [])]
            .sort((a, b) => a.order - b.order)
            .map((s) => `${clean(s.name)} (${s.proficiency}%)`);
        if (!skills.length && !category.description) continue;
        const lines = [
            `Skill category: ${clean(category.name)}`,
            clean(category.description),
            skills.length ? `Skills: ${skills.join(", ")}` : "",
        ].filter(Boolean);
        docs.push({
            id: `skills:${category._id}`,
            type: "skills",
            title: clean(category.name),
            text: lines.join("\n"),
            slug: category.slug,
        });
    }

    for (const e of educations) {
        const title = `${clean(e.degree)} in ${clean(e.field)}`;
        const lines = [
            `Education: ${title}`,
            `Institution: ${clean(e.institution)}`,
            `Period: ${fmtDate(e.startDate)} → ${fmtDate(e.endDate)}`,
        ];
        docs.push({
            id: `education:${e._id}`,
            type: "education",
            title,
            text: lines.join("\n"),
            slug: e.slug,
        });
    }

    const contactLines = socials.map((s) => `- ${clean(s.name)}: ${clean(s.link)}`).filter(Boolean);
    if (contactLines.length) {
        docs.push({
            id: "contact",
            type: "contact",
            title: "Contact & links",
            text: ["Contact & links:", ...contactLines].join("\n"),
        });
    }

    return docs;
}

/** Returns up to `maxChars` of the tail of `text`, snapped to a sentence or word boundary. */
function tailOverlap(text: string, maxChars: number): string {
    if (maxChars <= 0 || text.length <= maxChars) return "";
    const slice = text.slice(text.length - maxChars);
    const sentenceIdx = slice.indexOf(". ");
    if (sentenceIdx >= 0 && sentenceIdx < maxChars * 0.65) {
        return slice.slice(sentenceIdx + 2).trim();
    }
    const spaceIdx = slice.indexOf(" ");
    return (spaceIdx >= 0 ? slice.slice(spaceIdx + 1) : slice).trim();
}

/** Splits text into paragraph-aware pieces under `max` chars with optional
 *  trailing overlap, breaking long paragraphs on sentence/word boundaries
 *  before ever hard-slicing. */
export function splitText(
    text: string,
    max: number,
    overlap: number = CHUNK_OVERLAP_CHARS
): string[] {
    const cleaned = text.replace(/\r\n/g, "\n").trim();
    if (cleaned.length <= max) return [cleaned];

    const safeOverlap = Math.min(Math.max(0, overlap), Math.floor(max * 0.25));
    const paragraphs = cleaned
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
    const pieces: string[] = [];
    let current = "";

    const pushCurrent = () => {
        if (current.trim()) pieces.push(current.trim());
        current = "";
    };

    for (const para of paragraphs) {
        if (para.length > max) {
            pushCurrent();
            let rest = para;
            while (rest.length > max) {
                let cut = rest.lastIndexOf(". ", max);
                if (cut < max * 0.4) cut = rest.lastIndexOf("\n", max);
                if (cut < max * 0.4) cut = rest.lastIndexOf(" ", max);
                if (cut < max * 0.4) cut = max;
                const piece = rest.slice(0, cut + 1).trim();
                pieces.push(piece);
                const nextRest = rest.slice(cut + 1).trim();
                const carry = safeOverlap ? tailOverlap(piece, safeOverlap) : "";
                rest = carry && nextRest && `${carry} ${nextRest}`.length > piece.length / 2
                    ? `${carry} ${nextRest}`
                    : nextRest;
                if (rest.length >= para.length && pieces.length > 20) break;
            }
            if (rest) current = rest;
            continue;
        }
        if (current && `${current}\n\n${para}`.length > max) {
            const prev = current.trim();
            pushCurrent();
            const carry = safeOverlap ? tailOverlap(prev, safeOverlap) : "";
            current =
                carry && `${carry}\n\n${para}`.length <= max
                    ? `${carry}\n\n${para}`
                    : para;
        } else {
            current = current ? `${current}\n\n${para}` : para;
        }
    }
    pushCurrent();
    return pieces.filter(Boolean);
}

/** Deterministic chunks: one per document unless its text exceeds the cap. */
export function buildRagChunks(docs: readonly RagDocument[]): RagChunk[] {
    const chunks: RagChunk[] = [];
    for (const doc of docs) {
        const header = `[${doc.type}] ${doc.title}`;
        const parts = splitText(doc.text, Math.max(200, MAX_CHUNK_CHARS - header.length - 1));
        parts.forEach((part, index) => {
            chunks.push({
                id: parts.length === 1 ? doc.id : `${doc.id}:${index}`,
                docId: doc.id,
                type: doc.type,
                title: doc.title,
                ...(doc.slug ? { slug: doc.slug } : {}),
                text: `${header}\n${part}`,
            });
        });
    }
    return chunks;
}

const SECTIONS: Array<{ types: RagDocType[]; label: string }> = [
    { types: ["profile"], label: "PROFILE" },
    { types: ["about"], label: "ABOUT" },
    { types: ["experience"], label: "EXPERIENCE" },
    { types: ["project"], label: "PROJECTS" },
    { types: ["skills"], label: "SKILLS" },
    { types: ["education"], label: "EDUCATION" },
    { types: ["contact"], label: "CONTACT/LINKS" },
];

/** Full profile text used as the static fallback context. */
export function renderStaticContext(docs: readonly RagDocument[]): string {
    const parts: string[] = [];
    for (const section of SECTIONS) {
        const items = docs.filter((d) => section.types.includes(d.type));
        if (!items.length) continue;
        parts.push(`${section.label}:\n${items.map((d) => d.text).join("\n\n")}`);
    }
    return parts.join("\n\n") || "No profile data available.";
}
