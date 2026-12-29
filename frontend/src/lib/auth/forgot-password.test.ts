import { describe, expect, it } from "vitest";
import { RESET_BODY, RESET_SUBJECT, TEAM_EMAIL, resetRequestHref } from "./forgot-password";

describe("resetRequestHref", () => {
  it("opens an email to the team with the subject and message filled in", () => {
    const href = resetRequestHref();
    expect(href.startsWith(`mailto:${TEAM_EMAIL}?`)).toBe(true);
    const params = new URLSearchParams(href.split("?")[1]);
    expect(params.get("subject")).toBe(RESET_SUBJECT);
    expect(params.get("body")).toBe(RESET_BODY);
  });

  it("encodes spaces as %20, which every mail app reads", () => {
    expect(resetRequestHref()).not.toContain("+");
    expect(resetRequestHref()).toContain("Reset%20my%20SOLA%20password");
  });

  it("never asks for the old password", () => {
    expect(RESET_BODY.toLowerCase()).not.toMatch(/old password|current password/);
  });
});
