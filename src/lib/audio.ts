"use client";

import { splitPingNote, type PingItem } from "@/types/database";

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;

  if (!sharedAudioContext) {
    sharedAudioContext = new Ctx();
  }
  return sharedAudioContext;
}

/**
 * Call from a user gesture (click) to unlock Web Audio & SpeechSynthesis autoplay policy.
 */
export function unlockAudio(): boolean {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume();
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
      const silent = new SpeechSynthesisUtterance("");
      silent.volume = 0;
      window.speechSynthesis.speak(silent);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Synthesizes a clean two-tone cart bell chime with Web Audio API.
 * Zero external MP3 dependencies.
 */
export function playChime(kind: "ping" | "radar" = "ping"): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const notes =
      kind === "radar"
        ? [
            { freq: 880, offset: 0, dur: 0.22 },
            { freq: 1174.66, offset: 0.2, dur: 0.34 },
          ]
        : [
            { freq: 783.99, offset: 0, dur: 0.24 },
            { freq: 1046.5, offset: 0.22, dur: 0.24 },
            { freq: 1318.5, offset: 0.44, dur: 0.42 },
          ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(note.freq, now + note.offset);

      gain.gain.setValueAtTime(0.0001, now + note.offset);
      gain.gain.exponentialRampToValueAtTime(0.28, now + note.offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + note.offset + note.dur
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.offset);
      osc.stop(now + note.offset + note.dur + 0.02);
    }
  } catch {
    // Ignore audio errors caused by strict autoplay policy
  }
}

export function buildPingAnnouncement(ping: {
  items_json: PingItem[];
  distance_meters: number;
  note_preset: string;
  meeting_point?: string | null;
  order_note?: string | null;
}): string {
  const itemSummary =
    ping.items_json.length > 0
      ? ping.items_json.map((i) => `${i.qty} ${i.item_name}`).join(", ")
      : "pesanan baru";
  const { meetingPoint, orderNote } = splitPingNote(ping);
  return `Ada panggilan baru, ${itemSummary}, jarak ${ping.distance_meters} meter, titik temu: ${meetingPoint}${orderNote ? `, catatan pesanan: ${orderNote}` : ""}.`;
}

/**
 * Speaks Indonesian announcement using Web Speech API (lang = 'id-ID').
 * Always plays a fallback Web Audio chime before/when TTS is unavailable.
 */
export function speakIndonesian(text: string): boolean {
  playChime("ping");

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "id-ID";
    utterance.rate = 0.98;
    utterance.pitch = 1;
    utterance.volume = 1;

    const voices = synth.getVoices();
    const idVoice = voices.find((v) =>
      v.lang.toLowerCase().startsWith("id")
    );
    if (idVoice) {
      utterance.voice = idVoice;
    }

    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
