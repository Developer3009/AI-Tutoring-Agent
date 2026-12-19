import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VisualTutor — Learn by seeing",
  description:
    "Research-backed lessons with interactive diagrams and 3D models.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
