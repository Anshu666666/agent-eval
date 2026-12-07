"use client";

import { useRef } from "react";
import { useInView } from "motion/react";

export function ScrollReveal({
  children,
  className = "",
}: {
  children: (isActive: boolean) => React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, margin: "-80px" });

  return (
    <div ref={ref} className={className}>
      {children(isInView)}
    </div>
  );
}
