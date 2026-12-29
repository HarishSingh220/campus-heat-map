import type { Metadata } from "next";

import { ProfileView } from "./ProfileView";

export const metadata: Metadata = {
  title: "Profile",
  description:
    "Manage your Campus Chronicle profile, settings, avatar, bio and reacted notices.",
};

export default function ProfilePage() {
  return <ProfileView />;
}
