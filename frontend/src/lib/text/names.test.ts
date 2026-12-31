import { describe, expect, it } from "vitest";
import { formatDisplayName } from "./names";

describe("formatDisplayName", () => {
  it("capitalizes the first letter", () => {
    expect(formatDisplayName("nicole")).toBe("Nicole");
    expect(formatDisplayName("sarah")).toBe("Sarah");
    expect(formatDisplayName("Maya")).toBe("Maya");
  });

  it("keeps the rest of the capitalization as typed", () => {
    expect(formatDisplayName("mcKenzie")).toBe("McKenzie");
    expect(formatDisplayName("NOA")).toBe("NOA");
    expect(formatDisplayName("deAndra")).toBe("DeAndra");
  });

  it("capitalizes each part of a multi-part name", () => {
    expect(formatDisplayName("mary jane")).toBe("Mary Jane");
    expect(formatDisplayName("anna-lena")).toBe("Anna-Lena");
  });

  it("supports international names", () => {
    expect(formatDisplayName("élodie")).toBe("Élodie");
    expect(formatDisplayName("ñuria")).toBe("Ñuria");
    expect(formatDisplayName("øystein")).toBe("Øystein");
    expect(formatDisplayName("анна")).toBe("Анна");
    expect(formatDisplayName("ελένη")).toBe("Ελένη");
    expect(formatDisplayName("נועה")).toBe("נועה"); // no case in Hebrew
    expect(formatDisplayName("さくら")).toBe("さくら");
    expect(formatDisplayName("élodie")).toBe("Élodie"); // decomposed é
  });

  it("tidies whitespace and treats empty names as missing", () => {
    expect(formatDisplayName("  nicole   ann ")).toBe("Nicole Ann");
    expect(formatDisplayName("   ")).toBeNull();
    expect(formatDisplayName(null)).toBeNull();
    expect(formatDisplayName(undefined)).toBeNull();
  });
});
