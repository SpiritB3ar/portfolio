import { NextRequest } from "next/server";
import db from "@/lib/db";
import { attachTools, normalizeMetrics, withId } from "@/lib/mongo-util";
import { generateSlug } from "@/lib/slug-util";
import { ok, fail, serverError, parseBody, invalidatePortfolioCaches } from "@/lib/api";
import { projectSchema, toList } from "@/lib/validators";

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    try {
        const project = await db.orm.Project.include("metrics").where({ slug: slug }).first();
        if (!project) return fail(404, "Project not found");
        const [withTools] = await attachTools([project]);
        return ok({ ...withTools, metrics: normalizeMetrics(withTools.metrics) });
    } catch (error) {
        return serverError(error, "Failed to fetch project");
    }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    try {
        const parsed = await parseBody(request, projectSchema);
        if ("response" in parsed) return parsed.response;
        const { data } = parsed;

        const newSlug = generateSlug(data.title);
        if (newSlug !== slug) {
            const clash = await db.orm.Project.where({ slug: newSlug }).first();
            if (clash) return fail(409, "Project with this new title already exists");
        }

        const updated = await db.orm.Project.where({ slug: slug }).update({
            title: data.title,
            slug: newSlug,
            description: data.description,
            content: data.content,
            coverImage: data.coverImage,
            cover: data.coverImage, // legacy mirror
            githubUrl: data.githubUrl ?? null,
            liveUrl: data.liveUrl ?? null,
            link: data.liveUrl ?? data.githubUrl ?? "", // legacy mirror
            about: data.description, // legacy mirror
            category: data.category,
            technologies: toList(data.technologies),
            publishedAt: data.publishedAt,
        });
        if (!updated) return fail(404, "Project not found");

        // Replace metrics (Mongo has no multi-doc transaction here, so the
        // delete-then-insert window is documented as non-atomic).
        await db.orm.ProjectMetric.where({ projectId: updated._id }).deleteAndCount();
        const updatedMetrics = data.metrics?.length
            ? await db.orm.ProjectMetric.createAll(
                  data.metrics.map((metric, index) => ({
                      value: metric.value,
                      label: metric.label,
                      order: index,
                      projectId: updated._id,
                  }))
              )
            : [];

        invalidatePortfolioCaches(["/", "/projects", `/projects/${slug}`, `/projects/${updated.slug}`]);
        return ok({ ...withId(updated), metrics: normalizeMetrics(updatedMetrics) });
    } catch (error) {
        return serverError(error, "Failed to update project");
    }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    try {
        const project = await db.orm.Project.where({ slug: slug }).first();
        if (!project) return fail(404, "Project not found");

        // Children first (same pattern as experiences/[slug]) so metrics never
        // orphan in the collection.
        await db.orm.ProjectMetric.where({ projectId: project._id }).deleteAndCount();
        await db.orm.Project.where({ slug: slug }).delete();
        invalidatePortfolioCaches(["/", "/projects", `/projects/${slug}`]);
        return ok({ message: "Project deleted successfully" });
    } catch (error) {
        return serverError(error, "Failed to delete project");
    }
}
