"use client";

import { useEffect, useRef } from "react";

export function WaveGridBackground({
  children,
  colorBase = "#0c0e12",
  colorHigh = "#d4a359",
  className = "",
}: {
  children?: React.ReactNode;
  colorBase?: string;
  colorHigh?: string;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let t = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, canvas.clientWidth * dpr);
      canvas.height = Math.max(1, canvas.clientHeight * dpr);
    };
    resize();
    window.addEventListener("resize", resize);

    const draw = () => {
      t += 0.03;
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = colorBase;
      ctx.fillRect(0, 0, w, h);

      const cols = 28;
      const rows = 16;
      const cw = w / cols;
      const ch = h / rows;

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const dist = Math.hypot(x - cols / 2, y - rows / 2);
          const wave = Math.sin(dist * 0.45 - t * 1.8) * 0.5 + 0.5;
          const size = Math.max(2, wave * Math.min(cw, ch) * 0.42);
          ctx.fillStyle = colorHigh;
          ctx.globalAlpha = 0.08 + wave * 0.28;
          ctx.fillRect(x * cw + (cw - size) / 2, y * ch + (ch - size) / 2, size, size);
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [colorBase, colorHigh]);

  return (
    <div className={`relative w-full h-full overflow-hidden ${className}`}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full block" />
      <div className="relative z-10 h-full w-full">{children}</div>
    </div>
  );
}
