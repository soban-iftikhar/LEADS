import { describe, expect, it } from "vitest";
import { fill, sectionSchema, type SitePage } from "./fields";
import { SITE } from "./pages";

const sections = Object.entries(SITE as Record<string, SitePage>).flatMap(([page, p]) => Object.entries(p.sections).map(([key, section]) => [`${page}.${key}`, section] as const));

describe("site content", () => {
  it.each(sections)("%s: today's texts pass their own checks", (_, section) => {
    const values = Object.fromEntries(Object.entries(section.fields).map(([k, f]) => [k, f.value]));
    const r = sectionSchema(section).safeParse(values);
    expect(r.error?.issues ?? []).toEqual([]);
    expect(r.data).toEqual(values);
  });

  it("refuses bad links, a platform twice and an empty required text", () => {
    const header = sectionSchema(SITE.home.sections.header);
    const ok = Object.fromEntries(Object.entries(SITE.home.sections.header.fields).map(([k, f]) => [k, f.value]));
    const failsAt = (change: object) => header.safeParse({ ...ok, ...change }).error?.issues.map((i) => i.path.join("."));
    expect(failsAt({ social: [{ name: "X", href: "javascript:alert(1)" }] })).toEqual(["social.0.href"]);
    expect(failsAt({ social: [{ name: "X", href: "https://x.com/a" }, { name: "X", href: "https://x.com/b" }] })).toEqual(["social"]);
    expect(failsAt({ map: " ", email: "nope", phone: "12" })).toEqual(["email", "phone", "map"]);
  });

  it("fills in live facts and leaves unknown names alone", () => expect(fill("{count} in {city} {x}", { count: 3, city: "Islamabad" })).toBe("3 in Islamabad {x}"));
});
