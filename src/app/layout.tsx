import type { Metadata, Viewport } from "next";
import "@fontsource/anton/400.css";
import "@fontsource-variable/archivo";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Break Free Worldwide", template: "%s · Break Free" },
  description: "Break Free Worldwide Parent Portal and HQ — Pearland, Texas.",
  applicationName: "Break Free",
  appleWebApp: { capable: true, title: "Break Free", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#2c2d2c",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
