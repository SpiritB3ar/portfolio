"use client";
import { ReactNode, useState } from "react";
import { usePathname } from "next/navigation";
import Header from "./Header";
import SiteAtmosphere from "./SiteAtmosphere";
import RecruiterChat from "@/components/assistant/RecruiterChat";
import CommandPalette from "@/components/assistant/CommandPalette";
import { Toaster } from "@/components/ui/toaster";

interface MainLayoutProps {
  children: ReactNode;
}

function isAdminRoute(pathname: string) {
  return pathname.startsWith("/admin");
}

export default function MainLayout({ children }: MainLayoutProps) {
  const pathname = usePathname();
  const [paletteOpen, setPaletteOpen] = useState(false);

  if (isAdminRoute(pathname)) {
    return <>{children}</>;
  }

  return (
    <div className="relative min-h-[100dvh] overflow-x-clip bg-background transition-colors duration-300">
      <SiteAtmosphere />

      <Header active={pathname} onOpenPalette={() => setPaletteOpen(true)} />

      <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="pb-24 pt-20 md:pt-24">{children}</div>
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpen={() => setPaletteOpen(true)}
        onClose={() => setPaletteOpen(false)}
      />
      <RecruiterChat />
      <Toaster position="top-center" />
    </div>
  );
}
