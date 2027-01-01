"use client";
import { motion } from "framer-motion";
import { useMountedReducedMotion } from "@/hooks/useMountedReducedMotion";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  center?: boolean;
}

/**
 * Shared editorial page header for public routes.
 */
export const PageHeader = ({ title, subtitle, center }: PageHeaderProps) => {
  const reduce = useMountedReducedMotion();

  return (
    <motion.header
      initial={reduce ? false : { opacity: 0.92, y: 12 }}
      animate={reduce ? undefined : { opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.21, 0.6, 0.35, 1] }}
      className={`mb-10 w-full border-b border-border pb-8 md:mb-12 md:pb-10 ${
        center ? "flex flex-col items-center text-center" : ""
      }`}
    >
      <h1 className="font-display text-4xl font-bold leading-[1.04] tracking-[-0.03em] text-foreground sm:text-5xl md:text-6xl">
        {title}
      </h1>

      {subtitle && (
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          {subtitle}
        </p>
      )}
    </motion.header>
  );
};

export default PageHeader;
