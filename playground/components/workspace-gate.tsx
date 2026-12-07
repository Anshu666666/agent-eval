"use client";

import { usePathname } from "next/navigation";
import { WorkspaceClient } from "@/components/workspace-client";
import { GridPattern } from "@/components/landing/GridPattern";

const PLAYGROUND_ROUTES = ["/chat", "/data", "/evals", "/traces"];

export function WorkspaceGate() {
  const pathname = usePathname();
  const isPlayground = PLAYGROUND_ROUTES.some(
    (route) => pathname === route || pathname?.startsWith(`${route}/`)
  );

  if (!isPlayground) return null;
  return (
    <div className="relative min-h-screen bg-background">
      <GridPattern className="z-0" />
      <div className="relative z-10 [&>div]:bg-transparent [&_main]:bg-transparent">
        <WorkspaceClient />
      </div>
    </div>
  );
}
