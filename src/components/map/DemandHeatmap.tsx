"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type L from "leaflet";
import type { DemandPoint, RouteStop } from "@/types/database";

interface DemandHeatmapProps {
  center: { lat: number; lng: number };
  points: DemandPoint[];
  vendorPosition?: { lat: number; lng: number };
  routeStops?: RouteStop[];
  routeGeometry?: [number, number][];
  routingSource?: "osrm" | "fallback";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export default function DemandHeatmap({
  center,
  points,
  vendorPosition,
  routeStops = [],
  routeGeometry = [],
  routingSource = "fallback",
}: DemandHeatmapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const heatLayerRef = useRef<L.Layer | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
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
        .tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        })
        .addTo(map);

      mapRef.current = map;
      routeLayerRef.current = leaflet.layerGroup().addTo(map);
    }

    void initMap();

    return () => {
      active = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        heatLayerRef.current = null;
        routeLayerRef.current = null;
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
          0.8: "#00AA13",
          1.0: "#B91C1C",
        },
      })
      .addTo(map);
  }, [points]);

  // Update route polyline + vendor origin + numbered stop pins
  useEffect(() => {
    const map = mapRef.current;
    const leaflet = leafletRef.current;
    const layerGroup = routeLayerRef.current;
    if (!map || !leaflet || !layerGroup) return;

    layerGroup.clearLayers();

    if (routeGeometry.length >= 2) {
      leaflet
        .polyline(routeGeometry, {
          color: "#00AA13",
          weight: 4,
          opacity: 0.9,
          dashArray: routingSource === "fallback" ? "8 6" : undefined,
        })
        .addTo(layerGroup);
    }

    const boundsPoints: [number, number][] = [];

    if (vendorPosition) {
      const originIcon = leaflet.divIcon({
        className: "geroobag-buyer-icon",
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;gap:3px;">
            <span style="width:18px;height:18px;border-radius:9999px;background:#0F172A;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(15,23,42,0.35);"></span>
            <span style="white-space:nowrap;border-radius:9999px;background:#0F172A;color:#FFFFFF;padding:1px 7px;font-size:10px;font-weight:700;">Posisi Anda</span>
          </div>
        `,
        iconSize: [84, 38],
        iconAnchor: [42, 9],
      });

      leaflet
        .marker([vendorPosition.lat, vendorPosition.lng], {
          icon: originIcon,
          zIndexOffset: 700,
        })
        .addTo(layerGroup);

      boundsPoints.push([vendorPosition.lat, vendorPosition.lng]);
    }

    for (const stop of routeStops) {
      const labelShort = escapeHtml(
        stop.label.length > 18 ? `${stop.label.slice(0, 17)}…` : stop.label
      );
      const stopIcon = leaflet.divIcon({
        className: "geroobag-pin-icon",
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;gap:3px;">
            <div style="display:flex;align-items:center;gap:4px;border-radius:9999px;background:#00AA13;border:2px solid #FFFFFF;color:#FFFFFF;padding:3px 8px;box-shadow:0 4px 12px rgba(15,23,42,0.22);font-weight:800;font-size:11px;white-space:nowrap;">
              <span>#${stop.order}</span>
              <span style="background:rgba(255,255,255,0.22);border-radius:9999px;padding:0 5px;font-size:10px;">${stop.score}</span>
            </div>
            <span style="white-space:nowrap;border-radius:9999px;background:rgba(255,255,255,0.96);border:1px solid #E2E8F0;color:#0F172A;padding:1px 7px;font-size:10px;font-weight:700;box-shadow:0 2px 6px rgba(15,23,42,0.08);">${labelShort}</span>
          </div>
        `,
        iconSize: [130, 48],
        iconAnchor: [65, 16],
      });

      leaflet
        .marker([stop.lat, stop.lng], {
          icon: stopIcon,
          zIndexOffset: 600 - stop.order,
        })
        .addTo(layerGroup);

      boundsPoints.push([stop.lat, stop.lng]);
    }

    if (boundsPoints.length >= 2) {
      map.fitBounds(boundsPoints, { padding: [44, 44], maxZoom: 15 });
    }
  }, [vendorPosition, routeStops, routeGeometry, routingSource]);

  return (
    <div
      ref={containerRef}
      className="h-[340px] w-full overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#F1F5F9] sm:h-[420px]"
    />
  );
}
