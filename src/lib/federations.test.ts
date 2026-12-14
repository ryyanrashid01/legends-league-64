import { describe, expect, it } from "vitest";
import { federation } from "./federations";

describe("federation", () => {
  it("maps FIDE's IOC-style codes, which are not ISO alpha-2", () => {
    // The whole reason this table exists: GER is DE, NED is NL, SUI is CH.
    expect(federation("GER")?.flag).toBe("🇩🇪");
    expect(federation("NED")?.flag).toBe("🇳🇱");
    expect(federation("SUI")?.flag).toBe("🇨🇭");
    expect(federation("IRI")?.name).toBe("Iran");
  });

  it("handles the straightforward ones", () => {
    expect(federation("USA")?.flag).toBe("🇺🇸");
    expect(federation("IND")?.flag).toBe("🇮🇳");
    expect(federation("UZB")?.name).toBe("Uzbekistan");
  });

  it("uses subdivision flags for the UK home nations", () => {
    expect(federation("ENG")?.flag).toBe("🏴󠁧󠁢󠁥󠁮󠁧󠁿");
    expect(federation("SCO")?.flag).toBe("🏴󠁧󠁢󠁳󠁣󠁴󠁿");
    expect(federation("WLS")?.flag).toBe("🏴󠁧󠁢󠁷󠁬󠁳󠁿");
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
