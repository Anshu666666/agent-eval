"use client";

import { useRef } from "react";
import { useScroll, useTransform, motion } from "motion/react";

export function TextReveal({
  body,
  className = "",
}: {
  body: string;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start 0.9", "start 0.1"],
  });

  const tokens = body.split(" ");

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="sticky top-28 flex items-center py-12">
        <p className="text-2xl font-medium leading-snug tracking-tight text-foreground md:text-4xl">
          {tokens.map((token, i) => {
            const start = i / tokens.length;
            const end = (i + 1) / tokens.length;
            return (
              <Token key={i} progress={scrollYProgress} range={[start, end]}>
                {token}{" "}
              </Token>
            );
          })}
        </p>
      </div>
    </div>
  );
}

function Token({
  children,
  progress,
  range,
}: {
  children: React.ReactNode;
  progress: ReturnType<typeof useScroll>["scrollYProgress"];
  range: [number, number];
}) {
  const opacity = useTransform(progress, range, [0.15, 1]);
  return (
    <motion.span style={{ opacity }} className="inline-block mr-[0.25em]">
      {children}
    </motion.span>
  );
}
