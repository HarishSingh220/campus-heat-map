import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { TopicView } from "./TopicView";

export const metadata: Metadata = {
  title: "Notice",
  description:
    "A campus event notice from The Campus Chronicle, with venue, host, reactions and comments.",
};

export default function TopicPage() {
  return (
    <Suspense
      fallback={
        <div className="page-pad">
          <LoadingPanel label="Checking your press pass…" lines={4} />
        </div>
      }
    >
      <TopicView />
    </Suspense>
  );
}
