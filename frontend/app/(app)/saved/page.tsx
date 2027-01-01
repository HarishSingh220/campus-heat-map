import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { PAGE_PAD } from "@/lib/styles";
import { SavedView } from "./SavedView";

export const metadata: Metadata = {
  title: "Saved Events",
  description: "Events you bookmarked from the Campus Chronicle noticeboard.",
};

export default function SavedPage() {
  return (
    <Suspense
      fallback={
        <div className={PAGE_PAD}>
          <LoadingPanel label="Checking your press pass…" lines={4} />
        </div>
      }
    >
      <SavedView />
    </Suspense>
  );
}
