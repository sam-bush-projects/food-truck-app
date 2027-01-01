import { describe, expect, it } from "vitest";
import { stopState } from "../src/stop-state.ts";

/** A time on one summer day in Denver (UTC-6), as epoch ms. */
const at = (time: string) => Date.parse(`2027-05-12T${time}-06:00`);

const stop = { startsAt: at("11:30:00"), endsAt: at("14:00:00"), checkedInAt: null };

describe("live-map", () => {
  it("AC-1: a stop with no check-in is planned before and after its start, and ended at its end", () => {
    expect(stopState(stop, at("11:29:00"))).toBe("planned");
    expect(stopState(stop, at("12:00:00"))).toBe("planned");
    expect(stopState(stop, at("13:59:00"))).toBe("planned");
    expect(stopState(stop, at("14:00:00"))).toBe("ended");
    expect(stopState(stop, at("15:00:00"))).toBe("ended");
  });

  it("AC-2: a stop checked in at 11:25 is open from then until its end, and ended at 14:00", () => {
    const checkedIn = { ...stop, checkedInAt: at("11:25:00") };

    expect(stopState(checkedIn, at("11:24:00"))).toBe("planned");
    expect(stopState(checkedIn, at("11:25:00"))).toBe("open");
    expect(stopState(checkedIn, at("12:00:00"))).toBe("open");
    expect(stopState(checkedIn, at("13:59:00"))).toBe("open");
    expect(stopState(checkedIn, at("14:00:00"))).toBe("ended");
    expect(stopState(checkedIn, at("15:00:00"))).toBe("ended");
  });

  it("AC-27: asked and unanswered for 10 minutes, an open stop is unconfirmed", () => {
    const asked = { ...stop, checkedInAt: at("11:25:00"), askedAt: at("12:00:00") };
    expect(stopState(asked, at("12:09:59"))).toBe("open");
    expect(stopState(asked, at("12:10:00"))).toBe("unconfirmed");
  });
});
