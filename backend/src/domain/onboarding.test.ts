import { describe, expect, it } from "vitest";
import { isOnboardingStep, ONBOARDING_ORDER } from "./onboarding.js";

describe("onboarding order", () => {
  it("matches PRD §4.2 and the frontend", () => {
    expect(ONBOARDING_ORDER).toEqual(["style", "inspiration", "wardrobe", "review", "done"]);
  });

  it("recognises only real steps", () => {
    expect(isOnboardingStep("review")).toBe(true);
    expect(isOnboardingStep("admin")).toBe(false);
    expect(isOnboardingStep(undefined)).toBe(false);
  });
});
