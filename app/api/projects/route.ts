import { NextRequest } from "next/server";
import db from "@/lib/db";
import { attachTools, normalizeMetrics, withId } from "@/lib/mongo-util";
import { generateSlug } from "@/lib/slug-util";
import { ok, created, fail, serverError, parseBody, invalidatePortfolioCaches } from "@/lib/api";
import { projectSchema, toList } from "@/lib/validators";

export async function GET(request: NextRequest) {
    try {
        const projects = await db.orm.Project.include("metrics").orderBy({ publishedAt: -1 }).all();
        const withTools = await attachTools(projects);
        return ok(withTools.map((p) => ({ ...p, metrics: normalizeMetrics(p.metrics) })));
    } catch (error) {
        return serverError(error, "Failed to fetch projects");
    }
}

export async function POST(request: NextRequest) {
    try {
        const parsed = await parseBody(request, projectSchema);
        if ("response" in parsed) return parsed.response;
        const { data } = parsed;

        const slug = generateSlug(data.title);
        const existing = await db.orm.Project.where({ slug }).first();
        if (existing) return fail(409, "Project with this title already exists");

        const newProject = await db.orm.Project.create({
            title: data.title,
            slug,
            description: data.description,
            content: data.content,
            coverImage: data.coverImage,
            cover: data.coverImage, // legacy mirror (read by public frontend)
            githubUrl: data.githubUrl ?? null,
            liveUrl: data.liveUrl ?? null,
            link: data.liveUrl ?? data.githubUrl ?? "", // legacy mirror
            about: data.description, // legacy mirror
            category: data.category,
            technologies: toList(data.technologies),
            toolIDs: [],
            publishedAt: data.publishedAt,
        });

        const createdMetrics = data.metrics?.length
            ? await db.orm.ProjectMetric.createAll(
                  data.metrics.map((metric, index) => ({
                      value: metric.value,
                      label: metric.label,
                      order: index,
                      projectId: newProject._id,
                  }))
              )
            : [];

        invalidatePortfolioCaches(["/", "/projects", `/projects/${newProject.slug}`]);
        return created({ ...withId(newProject), metrics: normalizeMetrics(createdMetrics) });
    } catch (error) {
        return serverError(error, "Failed to create project");
    }
}
