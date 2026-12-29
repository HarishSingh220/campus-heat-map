import type { Metadata } from "next";

import { DashboardView } from "./DashboardView";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Overview of campus activity, events and peers.",
};

export default function DashboardPage() {
  return <DashboardView />;
}
