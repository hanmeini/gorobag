import { describe, expect, it } from "vitest";
import { isPatunganTableMissing, targetReached } from "@/lib/patungan";

describe("patungan helpers", () => {
  it("evaluates targetReached correctly for participants and minimum total", () => {
    expect(
      targetReached({ min_participants: 3, min_total_amount: 50000 }, 3, 50000)
    ).toBe(true);
    expect(
      targetReached({ min_participants: 3, min_total_amount: 50000 }, 2, 70000)
    ).toBe(false);
    expect(
      targetReached({ min_participants: 3, min_total_amount: 50000 }, 4, 40000)
    ).toBe(false);
    expect(
      targetReached({ min_participants: 2, min_total_amount: 0 }, 2, 1000)
    ).toBe(true);
  });

  it("detects missing patungan table error codes", () => {
    expect(isPatunganTableMissing({ code: "42P01" })).toBe(true);
    expect(isPatunganTableMissing({ code: "PGRST205" })).toBe(true);
    expect(
      isPatunganTableMissing({
        message: 'relation "public.group_orders" does not exist',
      })
    ).toBe(true);
    expect(isPatunganTableMissing({ code: "23505", message: "duplicate" })).toBe(
      false
    );
    expect(isPatunganTableMissing(null)).toBe(false);
  });
});
