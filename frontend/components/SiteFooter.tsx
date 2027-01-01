import Link from "next/link";

import { LINK_UNDERLINE } from "@/lib/styles";

export function SiteFooter() {
  return (
    <footer className="border-t-2 border-ink px-4 py-6 sm:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-masthead text-2xl leading-none text-ink">
          The Campus Chronicle
        </p>
        <p className="max-w-[46ch] text-sm italic leading-snug text-faded">
          Printed on campus, pinned by students. Notices are filed by verified
          contributors.
        </p>
        <div className="flex gap-5 text-sm font-bold">
          <Link
            href="/forum"
            className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center`}
          >
            Forum
          </Link>
          <Link
            href="/societies"
            className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center`}
          >
            Societies
          </Link>
          <Link
            href="/profile"
            className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center`}
          >
            Profile
          </Link>
        </div>
      </div>
    </footer>
  );
}
