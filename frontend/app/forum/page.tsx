import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { ForumView } from "./ForumView";

export const metadata: Metadata = {
  title: "The Forum",
  description:
    "Campus events, talks, markets and mixers filed by students and societies.",
};

export default function ForumPage() {
  return (
    <Suspense
      fallback={
        <div className="page-pad">
          <LoadingPanel label="Checking your press pass…" lines={4} />
        </div>
      }
    >
      <ForumView />
    </Suspense>
  );
}
