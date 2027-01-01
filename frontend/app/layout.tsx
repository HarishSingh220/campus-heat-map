import type { Metadata, Viewport } from "next";
import {
  Old_Standard_TT,
  Playfair_Display,
  UnifrakturMaguntia,
} from "next/font/google";
import type { ReactNode } from "react";

import { AuthProvider } from "@/components/AuthProvider";
import { SheetMotion } from "@/components/SheetMotion";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SmoothScrollProvider } from "@/components/SmoothScrollProvider";
import { DESK_FRAME, SHEET, SKIP_LINK } from "@/lib/styles";
import "./globals.css";

const mastheadFont = UnifrakturMaguntia({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-chronicle-masthead",
  display: "swap",
});

const headlineFont = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-chronicle-headline",
  display: "swap",
});

const bodyFont = Old_Standard_TT({
  weight: ["400", "700"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  variable: "--font-chronicle-body",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "The Campus Chronicle",
    template: "%s | The Campus Chronicle",
  },
  description:
    "Campus events, pinned to the map and reported by the people who were there.",
  applicationName: "The Campus Chronicle",
};

export const viewport: Viewport = {
  themeColor: "#E8DFC8",
  colorScheme: "light",
};

function NewspaperRail({
  label,
  reverse = false,
}: {
  label: string;
  reverse?: boolean;
}) {
  return (
    <aside
      aria-hidden="true"
      className="hidden w-10 shrink-0 flex-col items-center justify-between border-x border-ink/25 py-8 xl:flex"
    >
      <span className="size-2 bg-stamp" />
      <span
        className={`[writing-mode:vertical-rl] [text-orientation:mixed] font-body text-xs font-bold uppercase tracking-[0.12em] text-faded ${
          reverse ? "rotate-180" : ""
        }`}
      >
        {label}
      </span>
      <span className="h-16 w-px bg-ink/35" />
      <span className="grid size-8 place-items-center border border-ink font-masthead text-xl text-stamp">
        C
      </span>
    </aside>
  );
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${mastheadFont.variable} ${headlineFont.variable} ${bodyFont.variable}`}
    >
      <body>
        <AuthProvider>
          <SmoothScrollProvider>
            <a href="#main" className={SKIP_LINK}>
              Skip to main content
            </a>
            <div className={`${DESK_FRAME} paper-grain`}>
              <NewspaperRail label="The Campus Chronicle" />
              <div className={SHEET}>
                <SiteHeader />
                <SheetMotion>{children}</SheetMotion>
                <SiteFooter />
              </div>
              <NewspaperRail
                label="NSUT Dwarka · Map · Events · Notices"
                reverse
              />
            </div>
          </SmoothScrollProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
