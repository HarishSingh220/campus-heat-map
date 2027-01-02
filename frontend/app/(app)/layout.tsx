import type { ReactNode } from "react";

import { AppNav } from "@/components/AppNav";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100dvh-4rem)] w-full flex-1">
      <AppNav />
      <div className="min-w-0 flex-1 pb-32 desk:pb-0">{children}</div>
    </div>
  );
}
