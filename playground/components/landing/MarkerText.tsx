"use client";

import { motion } from "motion/react";

export function MarkerText({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={`relative inline-block px-1.5 py-0.5 ${className}`}>
      <motion.span
        aria-hidden="true"
        initial={{ scaleX: 0 }}
        whileInView={{ scaleX: 1 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-0 origin-left rounded bg-amber-400/25 dark:bg-amber-400/20"
      />
      <span className="relative z-10 font-semibold">{children}</span>
    </span>
  );
}
