import { describe, expect, it } from "vitest";
import { dateAndTime, karachiTime, publishState } from "./publish";

const now = new Date("2026-12-15T07:00:00Z");
const past = new Date("2026-12-10T07:00:00Z");
const later = new Date("2026-12-20T04:00:00Z");
const draft = { published: false, publishedAt: null };
const live = { published: true, publishedAt: past };

describe("publishState", () => {
  const run = (p: Partial<Parameters<typeof publishState>[0]>) => publishState({ now, at: now, ticked: false, before: null, mayPublish: true, ...p });
  it("publishes right away when ticked, with the chosen past date", () => {
    expect(run({ ticked: true, at: past })).toEqual(live);
    expect(run({ ticked: true, at: later })).toEqual({ published: true, publishedAt: now });
  });
  it("schedules a later date", () => expect(run({ at: later })).toEqual({ published: true, publishedAt: later }));
  it("asks for a later date when not ticked", () => {
    expect(run({ at: past })).toBeNull();
    expect(run({ at: past, before: live })).toBeNull();
  });
  it("leaves a draft a draft", () => expect(run({ at: past, before: draft })).toEqual(draft));
  it("never publishes for someone who may not", () => {
    expect(run({ ticked: true, mayPublish: false })).toEqual(draft);
    expect(run({ ticked: true, mayPublish: false, before: live })).toEqual(live);
  });
});

it("reads and writes Karachi time", () => {
  expect(karachiTime("2026-12-20", "09:00")).toEqual(later);
  expect(dateAndTime(later)).toEqual({ publishDate: "2026-12-20", publishTime: "09:00" });
});
