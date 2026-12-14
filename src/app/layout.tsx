import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: "Legends League 64",
  description:
    "Every 2700+ player resets to 2700 points on 1 January. Who had the best year?",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <body className="page-glow relative isolate flex min-h-full flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
