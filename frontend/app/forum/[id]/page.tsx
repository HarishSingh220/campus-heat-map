import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { PAGE_PAD } from "@/lib/styles";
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
        <div className={PAGE_PAD}>
          <LoadingPanel label="Checking your press pass…" lines={4} />
        </div>
      }
    >
      <TopicView />
    </Suspense>
  );
}
