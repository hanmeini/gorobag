import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import PwaRegistrar from "@/components/PwaRegistrar";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Geroobag — Lacak Gerobak Keliling Real-Time Semarang",
  description:
    "Platform real-time untuk pedagang kaki lima gerobak keliling dan pembeli di Semarang. 1-Tap Ping anti-prank, Voice TTS otomatis, Geofence Radar, Patungan, dan Demand Heatmap.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Geroobag",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#00AA13",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={plusJakartaSans.variable}>
      <body className="min-h-screen bg-[#F8FAFC] font-sans text-[#0F172A] antialiased overflow-x-hidden">
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}
