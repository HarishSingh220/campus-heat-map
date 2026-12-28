import type { Metadata } from "next";

import { MeView } from "./MeView";

export const metadata: Metadata = {
  title: "Your desk",
  description:
    "Manage your Campus Chronicle byline, avatar, bio and the notices you’ve reacted to.",
};

export default function MePage() {
  return <MeView />;
}
