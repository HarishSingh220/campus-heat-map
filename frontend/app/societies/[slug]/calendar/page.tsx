import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { PAGE_PAD } from "@/lib/styles";
import { SocietyCalendarView } from "./SocietyCalendarView";

export const metadata: Metadata = {
  title: "Society Calendar",
  description:
    "Every upcoming event from a campus society, grouped by month, with an .ics feed for your own calendar.",
};

export default async function SocietyCalendarPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return (
    <Suspense
      fallback={
        <div className={PAGE_PAD}>
          <LoadingPanel label="Opening the society calendar…" lines={4} />
        </div>
      }
    >
      <SocietyCalendarView slug={slug} />
    </Suspense>
  );
}
