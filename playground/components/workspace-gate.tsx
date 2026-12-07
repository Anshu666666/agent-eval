"use client";

import { usePathname } from "next/navigation";
import { WorkspaceClient } from "@/components/workspace-client";

const PLAYGROUND_ROUTES = ["/chat", "/data", "/evals", "/traces"];

export function WorkspaceGate() {
  const pathname = usePathname();
  const isPlayground = PLAYGROUND_ROUTES.some(
    (route) => pathname === route || pathname?.startsWith(`${route}/`)
  );

  if (!isPlayground) return null;
  return (
    <div className="relative z-10 flex min-h-screen w-full flex-col">
      <WorkspaceClient />
    </div>
  );
}
