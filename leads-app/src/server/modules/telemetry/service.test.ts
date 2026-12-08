import { describe, expect, it } from "vitest";
import { fingerprint } from "./service";

describe("error fingerprint", () => {
  it("groups the same error from different line and column numbers", () => {
    const a = fingerprint("x is undefined", "TypeError: x is undefined\n    at render (app.js:10:5)");
    const b = fingerprint("x is undefined", "TypeError: x is undefined\n    at render (app.js:10:9)");
    expect(a).toBe(b);
  });

  it("keeps different places apart", () => {
    expect(fingerprint("x is undefined", "at a (one.js:1:1)")).not.toBe(fingerprint("x is undefined", "at b (two.js:1:1)"));
  });
});
