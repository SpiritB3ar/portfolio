"use client";
import { useLanguage } from "@/providers/LanguageProvider";

export const AiHow = () => {
    const { t } = useLanguage();

    return (
        <section className="mb-12 sm:mb-14">
            <h2 className="mb-4 font-display text-2xl font-bold tracking-tight text-foreground">
                {t.ai.howTitle}
            </h2>
            <div className="divide-y divide-border border-y border-border">
                {t.ai.how.map((item) => (
                    <div
                        key={item.title}
                        className="grid grid-cols-1 gap-1.5 py-5 sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-8"
                    >
                        <h3 className="text-sm font-semibold text-foreground sm:text-base">
                            {item.title}
                        </h3>
                        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                            {item.text}
                        </p>
                    </div>
                ))}
            </div>
        </section>
    );
};
