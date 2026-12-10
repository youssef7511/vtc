import { describe, expect, it } from "vitest";
import { shiftPeriod, parisDate, parisMidnight } from "./account-reports-model";

describe("driver earnings periods", () => {
  it("groups Monday through Sunday even when the week crosses New Year", () => {
    expect(shiftPeriod("2026-01-01", "week", 0)).toBe("2025-12-29");
    expect(shiftPeriod("2026-01-01", "week", 1)).toBe("2026-01-05");
    expect(shiftPeriod("2026-01-04", "week", 0)).toBe("2025-12-29");
  });

  it("starts monthly and annual reports on the first day", () => {
    expect(shiftPeriod("2024-01-31", "month", 1)).toBe("2024-02-01");
    expect(shiftPeriod("2024-02-29", "month", 1)).toBe("2024-03-01");
    expect(shiftPeriod("2024-02-29", "year", 1)).toBe("2025-01-01");
  });

  it("uses midnight in Paris for report boundaries and history dates", () => {
    const midnight = parisMidnight("2026-12-09");
    expect(midnight.toISOString()).toBe("2026-12-08T23:00:00.000Z");
    expect(parisDate(new Date(midnight.getTime() - 1))).toBe("2026-12-08");
    expect(parisDate(midnight)).toBe("2026-12-09");
    expect(parisMidnight("2026-03-29", true).getTime() - parisMidnight("2026-03-29").getTime()).toBe(23 * 3600000);
    expect(parisMidnight("2026-10-25", true).getTime() - parisMidnight("2026-10-25").getTime()).toBe(25 * 3600000);
  });
});
