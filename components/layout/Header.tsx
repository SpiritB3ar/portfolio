"use client";
import Link from "next/link";
import { useState, useEffect, useSyncExternalStore } from "react";
import { Menu, Search, X } from "lucide-react";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { useLanguage } from "@/providers/LanguageProvider";
import { AnimatePresence, motion } from "framer-motion";
import { ThemeToggle } from "./ThemeToggle";
import { LogoMark } from "./LogoMark";

type HeaderProps = { active: string; onOpenPalette: () => void };

const Header: React.FC<HeaderProps> = ({ active, onOpenPalette }) => {
    const [menuOpen, setMenuOpen] = useState<boolean>(false);
    const isMac = useSyncExternalStore(
        () => () => {},
        () => /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent),
        () => true
    );
    const { t } = useLanguage();

    useEffect(() => {
        document.body.style.overflow = menuOpen ? "hidden" : "unset";
        return () => {
            document.body.style.overflow = "unset";
        };
    }, [menuOpen]);

    const navItems = [
        { name: t.nav.projects, linkTo: "/projects" },
        { name: t.nav.experience, linkTo: "/experience" },
        { name: t.nav.about, linkTo: "/about" },
        { name: t.nav.ai, linkTo: "/ai" },
    ];

    const mobileItems = [{ name: t.nav.home, linkTo: "/" }, ...navItems];

    return (
        <>
            <header className="fixed inset-x-0 top-0 z-50 border-b border-border/80 bg-background/95 transition-colors">
                <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
                    {/* Brand */}
                    <Logo />

                    {/* Desktop Navigation — all 4 primary sections visible */}
                    <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
                        {navItems.map((item) => (
                            <MenuItem key={item.linkTo} {...item} active={active} />
                        ))}
                    </nav>

                    {/* Utility Controls */}
                    <div className="flex items-center gap-1.5 sm:gap-2">
                        <button
                            type="button"
                            onClick={onOpenPalette}
                            aria-label={t.palette.title}
                            className="focus-ring pressable flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-brand-green/50 hover:text-foreground active:scale-95"
                        >
                            <Search size={14} />
                            <span className="hidden lg:inline">{t.palette.title}</span>
                            <kbd className="hidden rounded border border-border bg-muted px-1.5 py-px font-mono text-[10px] text-muted-foreground md:inline">
                                {isMac ? "⌘K" : "Ctrl K"}
                            </kbd>
                        </button>

                        <div className="hidden md:block">
                            <ThemeToggle />
                        </div>
                        <LanguageSwitcher />

                        <button
                            type="button"
                            onClick={() => setMenuOpen((v) => !v)}
                            className="focus-ring pressable rounded-lg p-2 text-foreground transition-colors hover:bg-muted active:scale-95 md:hidden"
                            aria-label={t.nav.toggleMenu}
                            aria-expanded={menuOpen}
                        >
                            {menuOpen ? <X size={20} /> : <Menu size={20} />}
                        </button>
                    </div>
                </div>
            </header>

            {/* Mobile Drawer */}
            <AnimatePresence>
                {menuOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.18 }}
                        className="fixed inset-0 z-50 md:hidden"
                        onClick={() => setMenuOpen(false)}
                    >
                        <div className="absolute inset-0 bg-black/60" />

                        <motion.div
                            initial={{ x: "100%" }}
                            animate={{ x: 0 }}
                            exit={{ x: "100%" }}
                            transition={{ duration: 0.24, ease: [0.21, 0.6, 0.35, 1] }}
                            className="absolute bottom-0 right-0 top-0 w-72 max-w-[85vw] border-l border-border bg-background shadow-2xl"
                            onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}
                        >
                            <div className="flex h-full flex-col">
                                <div className="flex items-center justify-between border-b border-border px-5 py-4">
                                    <Logo />
                                    <div className="flex items-center gap-1">
                                        <ThemeToggle />
                                        <button
                                            type="button"
                                            onClick={() => setMenuOpen(false)}
                                            aria-label={t.assistant.close}
                                            className="focus-ring rounded-lg p-2 text-foreground transition-colors hover:bg-muted"
                                        >
                                            <X size={20} />
                                        </button>
                                    </div>
                                </div>

                                <nav aria-label="Mobile" className="flex-1 px-4 py-6">
                                    <div className="space-y-1">
                                        {mobileItems.map((item) => (
                                            <div key={item.linkTo} onClick={() => setMenuOpen(false)}>
                                                <MenuItem {...item} active={active} isMobile />
                                            </div>
                                        ))}
                                    </div>
                                </nav>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
};

export default Header;

export const Logo = ({ compact = false }: { compact?: boolean }) => (
    <Link
        href="/"
        aria-label="dranzr home"
        className="focus-ring group flex items-center gap-2.5 rounded-lg"
    >
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-green text-white transition-transform duration-200 group-hover:scale-105 dark:text-background">
            <LogoMark className="h-4 w-4" />
        </div>
        {!compact && (
            <span className="font-display text-base font-bold tracking-tight text-foreground">
                dran<span className="text-brand-medium dark:text-brand-green">zr</span>
            </span>
        )}
    </Link>
);

export const MenuItem = ({
    name,
    linkTo,
    active,
    isMobile,
}: {
    name: string;
    linkTo: string;
    active: string;
    isMobile?: boolean;
}) => {
    const isActive =
        linkTo === "/"
            ? active === "/"
            : active === linkTo || active.startsWith(`${linkTo}/`);

    if (isMobile) {
        return (
            <Link
                href={linkTo}
                className={`focus-ring block rounded-lg px-3.5 py-2.5 text-base font-medium transition-colors ${
                    isActive
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                }`}
            >
                {name}
            </Link>
        );
    }

    return (
        <Link
            href={linkTo}
            className={`focus-ring relative rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                isActive
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground"
            }`}
        >
            <span>{name}</span>
            {isActive && (
                <span
                    aria-hidden
                    className="absolute inset-x-3.5 -bottom-[17px] h-[2px] bg-brand-green"
                />
            )}
        </Link>
    );
};
