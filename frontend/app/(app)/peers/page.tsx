import type { Metadata } from "next";

import { PeersView } from "./PeersView";

export const metadata: Metadata = {
  title: "Peers",
  description: "Track friends' locations on the campus map.",
};

export default function PeersPage() {
  return <PeersView />;
}
