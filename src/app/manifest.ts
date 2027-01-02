import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Geroobag — Lacak Gerobak Keliling Real-Time",
    short_name: "Geroobag",
    description:
      "Lacak dan panggil pedagang kaki lima gerobak keliling secara real-time dengan 1-Tap Ping, Radar Geofence, Patungan Titik Kumpul, dan notifikasi latar belakang.",
    start_url: "/",
    display: "standalone",
    background_color: "#F8FAFC",
    theme_color: "#00AA13",
    lang: "id",
    orientation: "portrait",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
