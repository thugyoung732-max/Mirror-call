import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MIRROR-CALL — Private video rooms",
  description: "Private browser video rooms with experimental real-time body tracking and character experiences.",
  applicationName: "MIRROR-CALL",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "MIRROR-CALL" }
};
export const viewport: Viewport = { themeColor: "#090b12", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}