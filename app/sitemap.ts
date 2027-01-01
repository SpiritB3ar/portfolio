import type { MetadataRoute } from "next";
import { getProjects } from "@/lib/data";

const SITE_URL = "https://dranzr.com";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const now = new Date();
    const staticRoutes: MetadataRoute.Sitemap = [
        { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
        { url: `${SITE_URL}/projects`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
        { url: `${SITE_URL}/experience`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
        { url: `${SITE_URL}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
        { url: `${SITE_URL}/ai`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    ];

    const projects = await getProjects().catch(() => []);
    const projectRoutes: MetadataRoute.Sitemap = projects.map((project) => ({
        url: `${SITE_URL}/projects/${project.slug}`,
        lastModified: project.publishedAt ? new Date(project.publishedAt) : now,
        changeFrequency: "monthly",
        priority: 0.7,
    }));

    return [...staticRoutes, ...projectRoutes];
}
