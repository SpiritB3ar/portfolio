export default function ProjectLoading() {
    return (
        <div
            role="status"
            aria-busy="true"
            className="relative z-10 space-y-8 py-14"
        >
            <span className="sr-only">Loading…</span>
            <div className="h-4 w-40 max-w-[60vw] animate-pulse rounded-full bg-muted" />
            <div className="h-16 w-3/4 max-w-2xl animate-pulse rounded-2xl bg-muted" />
            <div className="h-6 w-1/2 max-w-lg animate-pulse rounded-full bg-muted" />
            <div className="aspect-[16/9] w-full animate-pulse rounded-2xl bg-muted" />
            <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="space-y-2">
                        <div className="h-8 w-20 animate-pulse rounded-full bg-muted" />
                        <div className="h-3 w-28 max-w-full animate-pulse rounded-full bg-muted" />
                    </div>
                ))}
            </div>
            <div className="space-y-3">
                <div className="h-4 w-full max-w-3xl animate-pulse rounded-full bg-muted" />
                <div className="h-4 w-11/12 max-w-3xl animate-pulse rounded-full bg-muted" />
                <div className="h-4 w-4/5 max-w-3xl animate-pulse rounded-full bg-muted" />
            </div>
        </div>
    );
}
