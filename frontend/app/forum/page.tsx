import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { PAGE_PAD } from "@/lib/styles";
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
        <div className={PAGE_PAD}>
          <LoadingPanel label="Checking your press pass…" lines={4} />
        </div>
      }
    >
      <ForumView />
    </Suspense>
  );
}
