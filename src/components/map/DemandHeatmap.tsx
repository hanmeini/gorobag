"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type L from "leaflet";
import type { DemandPoint } from "@/types/database";

interface DemandHeatmapProps {
  center: { lat: number; lng: number };
  points: DemandPoint[];
}

export default function DemandHeatmap({ center, points }: DemandHeatmapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const heatLayerRef = useRef<L.Layer | null>(null);
  const leafletRef = useRef<typeof L | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    let active = true;

    async function initMap() {
      if (!containerRef.current || mapRef.current) return;

      const leafletMod = await import("leaflet");
      const leaflet = leafletMod.default ?? leafletMod;
      if (!active || !containerRef.current) return;

      // leaflet.heat attaches itself onto global window.L
      (window as unknown as { L: typeof L }).L = leaflet;
      await import("leaflet.heat");

      leafletRef.current = leaflet;
      const map = leaflet.map(containerRef.current, {
        center: [center.lat, center.lng],
        zoom: 14,
        scrollWheelZoom: true,
      });

      leaflet
        .tileLayer(
          "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
          {
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
          }
        )
        .addTo(map);

      mapRef.current = map;

      if (points.length > 0 && typeof leaflet.heatLayer === "function") {
        const heatData: [number, number, number][] = points.map((p) => [
          p.lat,
          p.lng,
          Math.max(0.5, p.weight),
        ]);
        const layer = leaflet
          .heatLayer(heatData, {
            radius: 32,
            blur: 22,
            maxZoom: 17,
            gradient: {
              0.25: "#FDE68A",
              0.55: "#F59E0B",
              0.8: "#EA580C",
              1.0: "#B91C1C",
            },
          })
          .addTo(map);
        heatLayerRef.current = layer;
      }
    }

    void initMap();

    return () => {
      active = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        heatLayerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update heat layer when points change
  useEffect(() => {
    const map = mapRef.current;
    const leaflet = leafletRef.current;
    if (!map || !leaflet || typeof leaflet.heatLayer !== "function") return;

    if (heatLayerRef.current) {
      map.removeLayer(heatLayerRef.current);
      heatLayerRef.current = null;
    }

    if (points.length === 0) return;

    const heatData: [number, number, number][] = points.map((p) => [
      p.lat,
      p.lng,
      Math.max(0.5, p.weight),
    ]);
    heatLayerRef.current = leaflet
      .heatLayer(heatData, {
        radius: 32,
        blur: 22,
        maxZoom: 17,
        gradient: {
          0.25: "#FDE68A",
          0.55: "#F59E0B",
          0.8: "#EA580C",
          1.0: "#B91C1C",
        },
      })
      .addTo(map);
  }, [points]);

  return (
    <div
      ref={containerRef}
      className="h-[340px] w-full overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#F1F5F9] sm:h-[400px]"
    />
  );
}
