import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Wave Webmail",
  description: "Wave Webmail — rebuilt on Next.js, React, TypeScript and Tailwind",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
