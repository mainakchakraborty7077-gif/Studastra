import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: "Writing pad · StudAstra" };
// Pinch-zoom off so writing never zooms the page; the board itself scales to fit.
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, themeColor: "#0a1016" };

export default function BoardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
