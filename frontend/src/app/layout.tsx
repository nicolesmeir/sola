import type { Metadata, Viewport } from "next";
import { Playfair_Display, Plus_Jakarta_Sans } from "next/font/google";
import Link from "next/link";
import { siteMetadata } from "@/lib/app/seo";
import "./globals.css";

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
});

export const metadata: Metadata = siteMetadata({
  environment: process.env.RAILWAY_ENVIRONMENT_NAME,
  searchIndexing: process.env.SEARCH_INDEXING,
  publicDomain: process.env.RAILWAY_PUBLIC_DOMAIN,
});

export const viewport: Viewport = {
  themeColor: "#fbf9f6",
  // Android: the on-screen keyboard shrinks the layout, so the stylist's message box stays above it.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${playfair.variable} ${jakarta.variable} h-full antialiased`}
    >
      <head>
        {/* Icon font used throughout the Stitch designs */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font, @next/next/google-font-display -- block avoids icon-name text flashing */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block"
        />
      </head>
      <body className="min-h-full flex flex-col bg-background font-sans text-body-md text-on-surface">
        <a
          href="#main"
          className="sr-only z-50 rounded-full bg-primary-container px-5 py-3 text-label-md text-white focus:not-sr-only focus:fixed focus:top-4 focus:left-4"
        >
          Skip to main content
        </a>
        {children}
        <footer className="px-margin-mobile py-6 text-center text-body-sm text-on-surface-variant lg:px-margin">
          <nav aria-label="Site information" className="flex justify-center gap-6">
            <Link href="/accessibility" className="underline underline-offset-[3px] hover:text-blush-deep">
              Accessibility statement
            </Link>
            <Link href="/privacy" className="underline underline-offset-[3px] hover:text-blush-deep">
              Privacy
            </Link>
          </nav>
        </footer>
      </body>
    </html>
  );
}
