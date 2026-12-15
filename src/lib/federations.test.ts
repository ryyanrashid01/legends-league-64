import { describe, expect, it } from "vitest";
import { federation } from "./federations";

describe("federation", () => {
  it("maps FIDE's IOC-style codes, which are not ISO alpha-2", () => {
    // The whole reason this table exists: GER is DE, NED is NL, SUI is CH.
    expect(federation("GER")?.flag).toBe("/flags/de.svg");
    expect(federation("NED")?.flag).toBe("/flags/nl.svg");
    expect(federation("SUI")?.flag).toBe("/flags/ch.svg");
    expect(federation("IRI")?.name).toBe("Iran");
  });

  it("handles the straightforward ones", () => {
    expect(federation("USA")?.flag).toBe("/flags/us.svg");
    expect(federation("IND")?.flag).toBe("/flags/in.svg");
    expect(federation("UZB")?.name).toBe("Uzbekistan");
  });

  it("uses subdivision assets for the UK home nations", () => {
    expect(federation("ENG")?.flag).toBe("/flags/gb-eng.svg");
    expect(federation("SCO")?.flag).toBe("/flags/gb-sct.svg");
    expect(federation("WLS")?.flag).toBe("/flags/gb-wls.svg");
  });

  it("gives players under no federation a neutral flag", () => {
    expect(federation("FID")?.name).toContain("FIDE");
  });

  it("falls back to the code rather than guessing a flag", () => {
    const unknown = federation("XYZ");
    expect(unknown?.flag).toBeNull();
    expect(unknown?.name).toBe("XYZ");
  });

  it("returns nothing for a missing federation", () => {
    expect(federation(null)).toBeNull();
    expect(federation("")).toBeNull();
  });
});
