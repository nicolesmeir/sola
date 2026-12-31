import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, insertUser, TEST_DATABASE_URL, type TestDb } from "../../test/db.js";
import { recordEvent } from "./events.js";
import { advanceOnboarding, ensureProfile, getProfile, getQuestionnaire, saveQuestionnaire } from "./profiles.js";

describe.skipIf(!TEST_DATABASE_URL)("profiles repo (as the app role)", () => {
  let db: TestDb;
  let maya: string;
  let noa: string;
  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
    maya = await insertUser(db.app!, "Maya");
    noa = await insertUser(db.app!, "Noa");
    await ensureProfile(db.app!, maya, "Maya");
    await ensureProfile(db.app!, noa, "Noa");
  });
  afterAll(async () => db?.cleanup());

  it("creates a profile on the style step, and is safe to repeat", async () => {
    await ensureProfile(db.app!, maya, "Someone else");
    expect(await getProfile(db.app!, maya)).toEqual({ displayName: "Maya", onboardingStep: "style" });
    expect(await getQuestionnaire(db.app!, maya)).toEqual({});
  });

  it("returns null for a user with no profile", async () => {
    expect(await getProfile(db.app!, "00000000-0000-0000-0000-000000000000")).toBeNull();
  });

  it("only moves onboarding forward", async () => {
    expect(await advanceOnboarding(db.app!, maya, "wardrobe")).toBe("wardrobe");
    expect(await advanceOnboarding(db.app!, maya, "inspiration")).toBe("wardrobe");
    expect(await advanceOnboarding(db.app!, maya, "wardrobe")).toBe("wardrobe");
    expect(await advanceOnboarding(db.app!, maya, "done")).toBe("done");
  });

  it("records events", async () => {
    await expect(recordEvent(db.app!, maya, "onboarding_completed", { seconds: 120 })).resolves.toBeUndefined();
  });

  describe("cross-account isolation", () => {
    it("one user's questionnaire never changes or shows another's", async () => {
      await saveQuestionnaire(db.app!, maya, { aesthetic: ["quiet-luxury"] });
      await saveQuestionnaire(db.app!, noa, { aesthetic: ["elevated-casual"] });
      expect(await getQuestionnaire(db.app!, maya)).toEqual({ aesthetic: ["quiet-luxury"] });
      expect(await getQuestionnaire(db.app!, noa)).toEqual({ aesthetic: ["elevated-casual"] });
    });

    it("advancing one user's onboarding leaves the other's alone", async () => {
      expect((await getProfile(db.app!, noa))?.onboardingStep).toBe("style");
      await advanceOnboarding(db.app!, noa, "inspiration");
      expect((await getProfile(db.app!, noa))?.onboardingStep).toBe("inspiration");
      expect((await getProfile(db.app!, maya))?.onboardingStep).toBe("done");
    });

    it("writing for a user without a profile changes nothing", async () => {
      expect(await saveQuestionnaire(db.app!, "00000000-0000-0000-0000-000000000000", { aesthetic: ["x"] })).toBe(false);
      expect(await advanceOnboarding(db.app!, "00000000-0000-0000-0000-000000000000", "done")).toBeNull();
    });
  });
});
