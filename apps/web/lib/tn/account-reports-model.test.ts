import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shiftPeriod, parisDate, parisMidnight } from "./account-reports-model";

describe("driver earnings periods", () => {
  it("groups Monday through Sunday even when the week crosses New Year", () => {
    assert.equal(shiftPeriod("2026-01-01", "week", 0), "2025-12-29");
    assert.equal(shiftPeriod("2026-01-01", "week", 1), "2026-01-05");
    assert.equal(shiftPeriod("2026-01-04", "week", 0), "2025-12-29");
  });

  it("starts monthly and annual reports on the first day", () => {
    assert.equal(shiftPeriod("2024-01-31", "month", 1), "2024-02-01");
    assert.equal(shiftPeriod("2024-02-29", "month", 1), "2024-03-01");
    assert.equal(shiftPeriod("2024-02-29", "year", 1), "2025-01-01");
  });

  it("uses midnight in Paris for report boundaries and history dates", () => {
    const midnight = parisMidnight("2026-12-09");
    assert.equal(midnight.toISOString(), "2026-12-08T23:00:00.000Z");
    assert.equal(parisDate(new Date(midnight.getTime() - 1)), "2026-12-08");
    assert.equal(parisDate(midnight), "2026-12-09");
    assert.equal(parisMidnight("2026-03-29", true).getTime() - parisMidnight("2026-03-29").getTime(), 23 * 3600000);
    assert.equal(parisMidnight("2026-10-25", true).getTime() - parisMidnight("2026-10-25").getTime(), 25 * 3600000);
  });
});
