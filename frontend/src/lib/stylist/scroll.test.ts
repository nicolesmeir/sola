import { describe, expect, it } from "vitest";
import { isNearBottom, onNewMessage } from "./scroll";

describe("isNearBottom", () => {
  it("is true at or near the end, false when reading further up", () => {
    expect(isNearBottom({ scrollTop: 600, scrollHeight: 1000, clientHeight: 400 })).toBe(true);
    expect(isNearBottom({ scrollTop: 520, scrollHeight: 1000, clientHeight: 400 })).toBe(true);
    expect(isNearBottom({ scrollTop: 100, scrollHeight: 1000, clientHeight: 400 })).toBe(false);
    expect(isNearBottom({ scrollTop: 0, scrollHeight: 300, clientHeight: 400 })).toBe(true); // nothing to scroll
  });
});

describe("onNewMessage", () => {
  it("always follows her own message, and only follows SOLA's reply if she was at the end", () => {
    expect(onNewMessage("student", false)).toBe("to-end");
    expect(onNewMessage("sola", true)).toBe("to-reply");
    expect(onNewMessage("sola", false)).toBe("stay");
  });
});
