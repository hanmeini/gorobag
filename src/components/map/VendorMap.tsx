"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo } from "react";
import L from "leaflet";
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  useMap,
} from "react-leaflet";
import { CATEGORY_LABELS, STOCK_STATUS_META, type NearbyVendor } from "@/types/database";

export interface GeofenceOverlay {
  lat: number;
  lng: number;
  radiusMeters: number;
}

interface VendorMapProps {
  center: { lat: number; lng: number };
  buyerLocation: { lat: number; lng: number };
  vendors: NearbyVendor[];
  selectedVendorId: string | null;
  onSelectVendor: (vendor: NearbyVendor) => void;
  geofenceCircles?: GeofenceOverlay[];
  activeRouteGeometry?: [number, number][] | null;
  recenterSignal?: number;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createBuyerIcon(): L.DivIcon {
  return L.divIcon({
    className: "geroobag-buyer-icon",
    html: `
      <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
        <span class="geroobag-buyer-pulse" style="position:absolute;inset:0;border-radius:9999px;background:rgba(37,99,235,0.35);"></span>
        <span style="position:relative;width:16px;height:16px;border-radius:9999px;background:#2563EB;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(15,23,42,0.3);"></span>
      </div>
    `,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function createVendorIcon(vendor: NearbyVendor, isSelected: boolean): L.DivIcon {
  const stockMeta = STOCK_STATUS_META[vendor.stock_status];
  const size = isSelected ? 48 : 40;
  const ringStyle = isSelected
    ? "box-shadow:0 0 0 4px rgba(234,88,12,0.28),0 8px 18px rgba(15,23,42,0.22);transform:scale(1.06);"
    : "box-shadow:0 4px 12px rgba(15,23,42,0.18);";
  const shortName = escapeHtml(
    vendor.cart_name.length > 18
      ? `${vendor.cart_name.slice(0, 17)}…`
      : vendor.cart_name
  );
  const categoryLabel = escapeHtml(CATEGORY_LABELS[vendor.category]);

  return L.divIcon({
    className: "geroobag-pin-icon",
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;">
        <div style="position:relative;width:${size}px;height:${size}px;border-radius:16px;background:${isSelected ? "#00AA13" : "#FFFFFF"};border:2.5px solid #00AA13;display:flex;align-items:center;justify-content:center;transition:transform 0.15s ease;${ringStyle}">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${isSelected ? "#FFFFFF" : "#00AA13"}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 7h18l-1.5 9h-15L3 7Z" />
            <path d="M6 7V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2" />
            <circle cx="8.5" cy="19.5" r="1.5" />
            <circle cx="15.5" cy="19.5" r="1.5" />
          </svg>
          <span style="position:absolute;top:-4px;right:-4px;width:13px;height:13px;border-radius:9999px;background:${stockMeta.color};border:2px solid #FFFFFF;" title="${escapeHtml(stockMeta.label)}"></span>
        </div>
        <div style="max-width:136px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:9999px;background:rgba(255,255,255,0.96);border:1px solid #E2E8F0;padding:2px 8px;font-size:11px;font-weight:700;color:#0F172A;box-shadow:0 2px 6px rgba(15,23,42,0.08);" title="${categoryLabel}">
          ${shortName}
        </div>
      </div>
    `,
    iconSize: [140, size + 26],
    iconAnchor: [70, size / 2],
  });
}

function MapViewportController({
  center,
  buyerLocation,
  selectedVendor,
  recenterSignal,
}: {
  center: { lat: number; lng: number };
  buyerLocation: { lat: number; lng: number };
  selectedVendor: NearbyVendor | null;
  recenterSignal?: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (recenterSignal && recenterSignal > 0) {
      map.flyTo([buyerLocation.lat, buyerLocation.lng], 16, {
        duration: 0.6,
      });
    }
  }, [recenterSignal, buyerLocation.lat, buyerLocation.lng, map]);

  useEffect(() => {
    if (selectedVendor) {
      map.panTo([selectedVendor.current_lat, selectedVendor.current_lng], {
        animate: true,
        duration: 0.45,
      });
    }
  }, [selectedVendor, map]);

  useEffect(() => {
    map.invalidateSize();
  }, [center.lat, center.lng, map]);

  return null;
}

export default function VendorMap({
  center,
  buyerLocation,
  vendors,
  selectedVendorId,
  onSelectVendor,
  geofenceCircles = [],
  activeRouteGeometry = null,
  recenterSignal = 0,
}: VendorMapProps) {
  const buyerIcon = useMemo(() => createBuyerIcon(), []);
  const selectedVendor = useMemo(
    () => vendors.find((v) => v.id === selectedVendorId) ?? null,
    [vendors, selectedVendorId]
  );

  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={15}
      scrollWheelZoom
      zoomControl
      className="h-full w-full"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      <MapViewportController
        center={center}
        buyerLocation={buyerLocation}
        selectedVendor={selectedVendor}
        recenterSignal={recenterSignal}
      />

      {geofenceCircles.map((circle, idx) => (
        <Circle
          key={`${circle.lat}-${circle.lng}-${circle.radiusMeters}-${idx}`}
          center={[circle.lat, circle.lng]}
          radius={circle.radiusMeters}
          pathOptions={{
            color: "#00AA13",
            weight: 2,
            dashArray: "6 6",
            fillColor: "#00AA13",
            fillOpacity: 0.08,
          }}
        />
      ))}

      {activeRouteGeometry && activeRouteGeometry.length >= 2 && (
        <Polyline
          positions={activeRouteGeometry}
          pathOptions={{
            color: "#00AA13",
            weight: 5,
            opacity: 0.88,
            dashArray: "10 8",
            lineCap: "round",
          }}
        />
      )}

      <Marker
        position={[buyerLocation.lat, buyerLocation.lng]}
        icon={buyerIcon}
        zIndexOffset={500}
      />

      {vendors.map((vendor) => {
        const isSelected = vendor.id === selectedVendorId;
        return (
          <Marker
            key={vendor.id}
            position={[vendor.current_lat, vendor.current_lng]}
            icon={createVendorIcon(vendor, isSelected)}
            zIndexOffset={isSelected ? 1000 : 200}
            eventHandlers={{
              click: () => onSelectVendor(vendor),
            }}
          />
        );
      })}
    </MapContainer>
  );
}
