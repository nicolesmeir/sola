import { describe, expect, it } from "vitest";
import { ONBOARDING_ORDER } from "@/lib/types";
import { appRedirect, isAfter, onboardingRedirect, STEP_PATH } from "./steps";

describe("onboarding order (PRD §4.2)", () => {
  it("is questionnaire → inspiration → wardrobe → review → done", () => {
    expect(ONBOARDING_ORDER).toEqual(["style", "inspiration", "wardrobe", "review", "done"]);
  });

  it("finished users land on the stylist chat", () => {
    expect(STEP_PATH.done).toBe("/stylist");
  });

  it("every step has a path", () => {
    for (const step of ONBOARDING_ORDER) expect(STEP_PATH[step]).toMatch(/^\//);
  });
});

describe("isAfter", () => {
  it("compares steps by position", () => {
    expect(isAfter("wardrobe", "style")).toBe(true);
    expect(isAfter("style", "wardrobe")).toBe(false);
    expect(isAfter("review", "review")).toBe(false);
  });
});

describe("onboardingRedirect", () => {
  it("lets users stay on their current step", () => {
    expect(onboardingRedirect("style", "style")).toBeNull();
    expect(onboardingRedirect("wardrobe", "wardrobe")).toBeNull();
  });

  it("lets users revisit earlier steps", () => {
    expect(onboardingRedirect("style", "review")).toBeNull();
    expect(onboardingRedirect("inspiration", "wardrobe")).toBeNull();
  });

  it("stops users skipping ahead", () => {
    expect(onboardingRedirect("review", "style")).toBe("/onboarding/style");
    expect(onboardingRedirect("wardrobe", "inspiration")).toBe("/onboarding/inspiration");
  });

  it("sends finished users to the app", () => {
    for (const page of ONBOARDING_ORDER) expect(onboardingRedirect(page, "done")).toBe("/stylist");
  });
});

describe("appRedirect", () => {
  it("lets finished users in", () => {
    expect(appRedirect("done")).toBeNull();
  });

  it("sends unfinished users back to their step", () => {
    expect(appRedirect("style")).toBe("/onboarding/style");
    expect(appRedirect("review")).toBe("/onboarding/review");
  });
});
