import db from "./db";
import { attachTools, normalizeMetrics, withId, withIds } from "./mongo-util";

export const getHomeData = async () => {
    const row = (await db.orm.UserDetail.all()).at(0) ?? null;
    return row ? withId(row) : null;
};

export const getSocialLinks = async () => withIds(await db.orm.UserSocialLinks.all());

export const getProjects = async () => {
    const projects = await db.orm.Project.include("metrics").orderBy({ publishedAt: -1 }).all();
    const withTools = await attachTools(projects);
    return withTools.map((p) => ({ ...p, metrics: normalizeMetrics(p.metrics) }));
};

export const getProjectBySlug = async (slug: string) => {
    const project = await db.orm.Project.include("metrics").where({ slug }).first();
    if (!project) return null;
    const [withTools] = await attachTools([project]);
    return { ...withTools, metrics: normalizeMetrics(withTools.metrics) };
};

/** Siblings ordered newest-first, used for prev/next navigation on the detail page. */
export const getProjectNav = async (slug: string) => {
    const projects = await db.orm.Project.orderBy({ publishedAt: -1 }).all();
    const index = projects.findIndex((p) => p.slug === slug);
    if (index === -1) return { prev: null, next: null };
    return {
        prev: projects[index + 1] ? { slug: projects[index + 1].slug, title: projects[index + 1].title } : null,
        next: projects[index - 1] ? { slug: projects[index - 1].slug, title: projects[index - 1].title } : null,
    };
};

export const getAboutParagraphs = async () =>
    withIds(await db.orm.AboutContent.orderBy({ createdAt: 1 }).all());

export const getSkillCategories = async () => {
    const cats = await db.orm.SkillCategory.include("skills").orderBy({ order: 1 }).all();
    return cats.map((c) => ({
        ...withId(c),
        skills: withIds([...c.skills].sort((a, b) => a.order - b.order)),
    }));
};

export const getExperiences = async () => {
    const exps = await db.orm.Experience.include("inputs").orderBy({ startDate: -1 }).all();
    return exps.map((e) => ({ ...withId(e), inputs: withIds(e.inputs) }));
};

export const getEducations = async () =>
    withIds(await db.orm.Education.orderBy({ startDate: -1 }).all());
