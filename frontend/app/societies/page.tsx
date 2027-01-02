import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { PAGE_PAD } from "@/lib/styles";
import { SocietiesView } from "./SocietiesView";

export const metadata: Metadata = {
  title: "Societies",
  description:
    "The campus society directory: verified clubs, their pages, events and followers.",
};

export default function SocietiesPage() {
  return (
    <Suspense
      fallback={
        <div className={PAGE_PAD}>
          <LoadingPanel label="Opening the society directory…" lines={4} />
        </div>
      }
    >
      <SocietiesView />
    </Suspense>
  );
}
