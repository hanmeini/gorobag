import { describe, expect, it } from "vitest";
import { splitPingNote } from "@/types/database";

describe("ping note splitting & verification helpers", () => {
  it("prefers separated meeting_point and order_note columns", () => {
    expect(
      splitPingNote({
        note_preset: "combined",
        meeting_point: "Depan pagar biru",
        order_note: "Tidak pakai pedas",
      })
    ).toEqual({
      meetingPoint: "Depan pagar biru",
      orderNote: "Tidak pakai pedas",
    });
  });

  it("parses legacy combined note_preset format", () => {
    expect(
      splitPingNote({
        note_preset: "Titik temu: Depan minimarket. Catatan: Bungkus pisah kuah",
      })
    ).toEqual({
      meetingPoint: "Depan minimarket",
      orderNote: "Bungkus pisah kuah",
    });
  });

  it("handles legacy single order note presets", () => {
    expect(splitPingNote({ note_preset: "Bawa uang pas" })).toEqual({
      meetingPoint: "lokasi kamu",
      orderNote: "Bawa uang pas",
    });
  });
});
