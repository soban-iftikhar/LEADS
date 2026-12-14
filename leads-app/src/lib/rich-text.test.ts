import { describe, expect, it } from "vitest";
import { cleanHtml, htmlText } from "./rich-text";

describe("cleanHtml", () => {
  it("keeps what the toolbar makes", () => {
    const html = '<h2>Papers</h2><p style="text-align:center"><strong>One</strong> <em>two</em> <u>three</u> <s>four</s></p><ul><li>a</li><li>b</li></ul><ol><li>c</li></ol><blockquote>Said</blockquote>';
    expect(cleanHtml(html)).toBe(html);
    expect(cleanHtml(cleanHtml(html))).toBe(html);
  });
  it("turns a browser's own tags into ours", () => {
    expect(cleanHtml('Hi<div align="right"><b>a</b><strike>b</strike><font color="red">c</font></div><h1>T</h1>')).toBe('<p>Hi</p><p style="text-align:right"><strong>a</strong><s>b</s>c</p><h2>T</h2>');
  });
  it.each([
    ["<script>alert(1)</script><p>x</p>", "<p>x</p>"],
    ["<style>p{}</style><p>x</p>", "<p>x</p>"],
    ['<p onclick="alert(1)" style="position:fixed;background:url(x)">x</p>', "<p>x</p>"],
    ['<a href="javascript:alert(1)">x</a>', "<p>x</p>"],
    ['<a href="&#106;avascript:alert(1)">x</a>', "<p>x</p>"],
    ['<a href=" java\nscript:alert(1)">x</a>', "<p>x</p>"],
    ['<a href="//evil.example">x</a>', "<p>x</p>"],
    ['<img src="https://evil.example/a.png" onerror="alert(1)">', ""],
    ['<img src=x onerror=alert(1)//', "<p>&lt;img src=x onerror=alert(1)//</p>"],
    ["<svg><script>alert(1)</script></svg>", ""],
    ["<p>&lt;script&gt;</p>", "<p>&lt;script&gt;</p>"],
    ["<!-- <p>x</p> --><iframe src='https://x.example'></iframe>", ""],
    ['<a href=\'/x"onmouseover="alert(1)\'>x</a>', "<p>x</p>"],
  ])("makes %s safe", (input, output) => expect(cleanHtml(input)).toBe(output));
  it("opens other sites in a new tab, our own pages in this one", () => {
    expect(cleanHtml('<a href="https://cda.gov.pk/?a=1&amp;b=2">CDA</a> <a href="/about">us</a>')).toBe('<p><a href="https://cda.gov.pk/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">CDA</a> <a href="/about">us</a></p>');
  });
  it("closes what was left open and drops empty lines", () => {
    expect(cleanHtml("<ul><li>a<li><b>b</ul><p><br></p>")).toBe("<ul><li>a</li><li><strong>b</strong></li></ul>");
  });
  it("keeps our own pictures", () => {
    expect(cleanHtml('<img src="/uploads/blog/a.jpg" alt="A &quot;b&quot;">')).toBe('<p><img src="/uploads/blog/a.jpg" alt="A &quot;b&quot;" loading="lazy"></p>');
  });
  it("stays quick on hostile input", () => {
    const start = performance.now();
    cleanHtml('<a "'.repeat(15_000));
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

it("reads the words of an article", () => expect(htmlText("<h2>One</h2><p>two &amp; three</p>")).toBe("One two & three"));
