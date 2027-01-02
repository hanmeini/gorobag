"use client";

import { useEffect } from "react";

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const bytes = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    bytes[i] = rawData.charCodeAt(i);
  }
  return bytes.buffer as ArrayBuffer;
}

/**
 * Registers the PWA service worker safely on mount.
 */
export default function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Service worker registration is progressive enhancement
    });
  }, []);

  return null;
}

/**
 * Requests OS Notification permission and registers a Web Push subscription
 * when VAPID public key is configured on the server.
 */
export async function enableBackgroundPushNotifications(): Promise<{
  ok: boolean;
  reason: string;
}> {
  if (typeof window === "undefined") {
    return { ok: false, reason: "Tidak berjalan di browser." };
  }
  if (!("Notification" in window)) {
    return { ok: false, reason: "Browser ini tidak mendukung notifikasi." };
  }

  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();

  if (permission !== "granted") {
    return {
      ok: false,
      reason: "Izin notifikasi belum diberikan di browser.",
    };
  }

  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    return {
      ok: true,
      reason: "Notifikasi browser aktif (Web Push penuh tidak tersedia).",
    };
  }

  try {
    const configRes = await fetch("/api/push/subscribe", { cache: "no-store" });
    const config = (await configRes.json()) as {
      configured?: boolean;
      publicKey?: string | null;
    };

    if (!config.configured || !config.publicKey) {
      return {
        ok: true,
        reason:
          "Notifikasi browser aktif! (Isi kunci VAPID untuk push saat app tertutup.)",
      };
    }

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.publicKey),
      });
    }

    const saveRes = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(subscription.toJSON()),
    });

    if (!saveRes.ok) {
      return {
        ok: false,
        reason: "Gagal mendaftarkan notifikasi latar belakang.",
      };
    }

    return {
      ok: true,
      reason: "Notifikasi latar belakang aktif!",
    };
  } catch {
    return {
      ok: true,
      reason: "Notifikasi browser aktif (koneksi Web Push tertunda).",
    };
  }
}
