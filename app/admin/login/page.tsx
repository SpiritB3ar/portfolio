"use client";

import React, { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Lock, Loader2, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { readErrorMessage } from "@/lib/request-util";

function safeNextPath(raw: string | null): string {
    if (!raw || !raw.startsWith("/admin") || raw.startsWith("//") || raw === "/admin/login") {
        return "/admin";
    }
    return raw;
}

function AdminLoginForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [key, setKey] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!key.trim() || submitting) return;
        setSubmitting(true);
        setError(null);
        try {
            const res = await fetch("/api/admin/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ key }),
            });
            if (!res.ok) {
                throw new Error(await readErrorMessage(res, "Invalid admin key"));
            }
            const next = safeNextPath(searchParams.get("next"));
            router.replace(next);
            router.refresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to sign in");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="flex min-h-screen items-center justify-center bg-background p-4">
            <Card className="w-full max-w-sm border-border">
                <CardHeader className="space-y-1">
                    <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-brand-green/15 text-brand-medium dark:text-brand-green">
                        <Lock className="h-5 w-5" />
                    </div>
                    <CardTitle className="text-2xl">Admin sign in</CardTitle>
                    <CardDescription>
                        Enter your admin key to manage portfolio content.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="admin-key">Admin key</Label>
                            <Input
                                id="admin-key"
                                type="password"
                                autoComplete="current-password"
                                placeholder="Enter admin key"
                                value={key}
                                onChange={(e) => setKey(e.target.value)}
                                required
                                autoFocus
                            />
                        </div>

                        {error && (
                            <p role="alert" className="text-sm text-destructive">
                                {error}
                            </p>
                        )}

                        <Button
                            type="submit"
                            className="w-full gap-2"
                            disabled={submitting || !key.trim()}
                        >
                            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                            {submitting ? "Signing in..." : "Sign in"}
                        </Button>

                        <div className="pt-2 text-center">
                            <Link
                                href="/"
                                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
                            >
                                <ArrowLeft className="h-3.5 w-3.5" />
                                Back to portfolio
                            </Link>
                        </div>
                    </form>
                </CardContent>
            </Card>
        </div>
    );
}

export default function AdminLoginPage() {
    return (
        <Suspense
            fallback={
                <div className="flex min-h-screen items-center justify-center bg-background">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
            }
        >
            <AdminLoginForm />
        </Suspense>
    );
}
