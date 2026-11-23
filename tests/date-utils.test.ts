import { describe, it, expect } from "vitest";
import { formatThaiDateString, formatThaiEpochDate, formatThaiEpochTime, addDaysToDateStr, countBookingDays, isOvertimeRange, spansWeekend } from "../lib/date-utils";

describe("Date Utilities - multi-day booking helpers", () => {
  it("addDaysToDateStr moves across month/year boundaries", () => {
    expect(addDaysToDateStr("2026-11-24", 2)).toBe("2026-11-26");
    expect(addDaysToDateStr("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDaysToDateStr("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToDateStr("2026-11-24", 0)).toBe("2026-11-24");
  });

  it("countBookingDays is inclusive and 0 for invalid ranges", () => {
    expect(countBookingDays("2026-11-24", "2026-11-24")).toBe(1);
    expect(countBookingDays("2026-11-24", "2026-11-26")).toBe(3);
    expect(countBookingDays("2026-11-30", "2026-12-02")).toBe(3);
    expect(countBookingDays("2026-11-26", "2026-11-24")).toBe(0);
    expect(countBookingDays("", "2026-11-24")).toBe(0);
    expect(countBookingDays("2026-11-24", "bad")).toBe(0);
  });

  it("isOvertimeRange flags times outside 08:30-16:30 only", () => {
    expect(isOvertimeRange("09:00", "12:00")).toBe(false);
    expect(isOvertimeRange("08:30", "16:30")).toBe(false);
    expect(isOvertimeRange("08:00", "12:00")).toBe(true);
    expect(isOvertimeRange("13:00", "17:00")).toBe(true);
  });

  it("spansWeekend detects Saturday/Sunday inside the range", () => {
    // 2026-11-24 Tue .. 2026-11-26 Thu -> no weekend
    expect(spansWeekend("2026-11-24", "2026-11-26")).toBe(false);
    // Thu 26 .. Mon 30 -> includes Sat 28 / Sun 29
    expect(spansWeekend("2026-11-26", "2026-11-30")).toBe(true);
    // single Saturday
    expect(spansWeekend("2026-11-28", "2026-11-28")).toBe(true);
    // invalid / reversed range
    expect(spansWeekend("2026-11-30", "2026-11-26")).toBe(false);
    expect(spansWeekend("bad", "2026-11-26")).toBe(false);
  });
});

describe("Date Utilities - Thai Buddhist Era", () => {
  it("should format YYYY-MM-DD string to Thai Buddhist date (31 ตุลาคม 2569)", () => {
    expect(formatThaiDateString("2026-10-31")).toBe("31 ตุลาคม 2569");
    expect(formatThaiDateString("2026-11-16")).toBe("16 พฤศจิกายน 2569");
    expect(formatThaiDateString("2026-01-01")).toBe("1 มกราคม 2569");
    expect(formatThaiDateString("2026-12-31")).toBe("31 ธันวาคม 2569");
  });

  it("should handle empty or invalid date strings gracefully", () => {
    expect(formatThaiDateString("")).toBe("");
    expect(formatThaiDateString("invalid")).toBe("invalid");
  });

  it("should format epoch seconds to Thai Buddhist date and time", () => {
    // 2026-10-31 09:00:00 Bangkok time (UTC+7)
    // 2026-10-31 02:00:00 UTC
    const epochSec = Math.floor(Date.UTC(2026, 9, 31, 2, 0, 0) / 1000);
    expect(formatThaiEpochDate(epochSec)).toBe("31 ตุลาคม 2569");
    expect(formatThaiEpochTime(epochSec)).toBe("09:00 น.");
  });

  it("should support short month when requested", () => {
    const epochSec = Math.floor(Date.UTC(2026, 9, 31, 2, 0, 0) / 1000);
    expect(formatThaiEpochDate(epochSec, false)).toBe("31 ต.ค. 2569");
  });
});

import { baseBookingCode } from "../lib/types";

describe("baseBookingCode", () => {
  it("strips the per-day suffix of multi-day rows only", () => {
    expect(baseBookingCode("BK-202611-AB12")).toBe("BK-202611-AB12");
    expect(baseBookingCode("BK-202611-AB12-D2")).toBe("BK-202611-AB12");
    expect(baseBookingCode("BK-202611-AB12-D5")).toBe("BK-202611-AB12");
  });
});
