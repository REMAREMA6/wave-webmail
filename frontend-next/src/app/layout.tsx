import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Larkfield Mail",
  description: "Write and send email",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
