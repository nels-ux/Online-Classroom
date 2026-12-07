import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gather — a calmer classroom",
  description: "A welcoming home for classroom activities and student work.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
