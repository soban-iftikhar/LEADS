import { describe, expect, it } from "vitest";
import { articleBlocks, articleHtml, readMinutes } from "./article";

describe("articleBlocks", () => {
  it("splits paragraphs, headings and lists", () => {
    expect(articleBlocks("One.\n\n## Papers\n\n- a\n- b\n\nEnd.")).toEqual([
      { kind: "p", text: "One." },
      { kind: "h2", text: "Papers" },
      { kind: "ul", items: ["a", "b"] },
      { kind: "p", text: "End." },
    ]);
  });
  it("accepts a heading directly above its text, and Windows line ends", () => {
    expect(articleBlocks("## Papers\r\nText")).toEqual([
      { kind: "h2", text: "Papers" },
      { kind: "p", text: "Text" },
    ]);
  });
  it("keeps markup as plain text", () => {
    expect(articleBlocks("<script>x</script>")).toEqual([{ kind: "p", text: "<script>x</script>" }]);
  });
});

it("makes HTML of a plain-text article and leaves HTML alone", () => {
  expect(articleHtml("One & two\nthree\n\n## Papers\n\n- a\n- <b>")).toBe("<p>One &amp; two<br>three</p><h2>Papers</h2><ul><li>a</li><li>&lt;b&gt;</li></ul>");
  expect(articleHtml("<p>One</p>")).toBe("<p>One</p>");
});

it("reads at 200 words a minute, at least one minute", () => {
  expect(readMinutes("word")).toBe(1);
  expect(readMinutes(Array(600).fill("word").join(" "))).toBe(3);
});
