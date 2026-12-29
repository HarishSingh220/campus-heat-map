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
            <div className={DESK_FRAME}>
              <div className={`${SHEET} paper-grain`}>
                <SiteHeader />
                <SheetMotion>{children}</SheetMotion>
                <SiteFooter />
              </div>
            </div>
          </SmoothScrollProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
