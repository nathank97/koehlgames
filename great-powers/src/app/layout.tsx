import type { Metadata, Viewport } from "next";
import "@fontsource/im-fell-english-sc/400.css";
import "@fontsource/im-fell-english/400-italic.css";
import "@fontsource/alegreya-sans/400.css";
import "@fontsource/alegreya-sans/500.css";
import "@fontsource/alegreya-sans/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "The Great Powers | Koehl Games",
  description: "Negotiate alliances, command armies, conquer Europe and decide which of your friends you can actually trust.",
  manifest: "/great-powers/manifest.webmanifest",
  icons: { icon: "/great-powers/icon-192.png", apple: "/great-powers/icon-180.png" },
  appleWebApp: { capable: true, title: "Great Powers", statusBarStyle: "black-translucent" },
  other: { "koehl-game": "great-powers" },
  robots: { index: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0f1c2e", interactiveWidget: "resizes-content" };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
