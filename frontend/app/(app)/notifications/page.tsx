import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { PAGE_PAD } from "@/lib/styles";
import { NotificationsView } from "./NotificationsView";

export const metadata: Metadata = {
  title: "Notifications",
  description:
    "Event reminders, society news and changes to the events you follow.",
};

export default function NotificationsPage() {
  return (
    <Suspense
      fallback={
        <div className={PAGE_PAD}>
          <LoadingPanel label="Checking your press pass…" lines={4} />
        </div>
      }
    >
      <NotificationsView />
    </Suspense>
  );
}
