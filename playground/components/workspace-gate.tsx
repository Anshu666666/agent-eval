"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { WorkspaceClient } from "@/components/workspace-client";

const PLAYGROUND_ROUTES = ["/chat", "/data", "/evals", "/traces"];

export function WorkspaceGate() {
  const pathname = usePathname();
  const isPlayground = PLAYGROUND_ROUTES.some(
    (route) => pathname === route || pathname?.startsWith(`${route}/`)
  );

  useEffect(() => {
    if (!isPlayground) return;
    const prevHtml = document.documentElement.style.overflow;
    const prevBody = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prevHtml;
      document.body.style.overflow = prevBody;
    };
  }, [isPlayground]);

  if (!isPlayground) return null;
  return <WorkspaceClient />;
}
