import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "MET Academy Admin",
  description: "MET Academy Administration Portal",
  // The portal has its own FR/EN switch. Browser translation rewrites the page under React
  // and crashes it ("insertBefore ... not a child of this node"), so ask browsers not to.
  other: { google: "notranslate" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" translate="no" className="h-full antialiased notranslate">
      <body className="min-h-full flex flex-col">
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
