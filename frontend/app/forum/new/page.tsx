import type { Metadata } from "next";

import { NewTopicView } from "./NewTopicView";

export const metadata: Metadata = {
  title: "Post an event",
  description:
    "File a campus event notice for The Campus Chronicle with a pinned venue.",
};

export default function NewTopicPage() {
  return <NewTopicView />;
}
