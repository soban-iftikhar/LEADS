import { describe, expect, it } from "vitest";
import { CHAT_AREAS, CHAT_TOPICS } from "@/lib/chatbot";
import { systemPrompt } from "./prompt";

const facts = { cities: ["Islamabad", "Rawalpindi"], plans: [{ name: "Starter", leads: 25, pricePkr: "50,000", days: 60 }] };

describe("systemPrompt", () => {
  it("states the current plans and cities so answers match the pricing page", () => {
    const p = systemPrompt("marketing", facts);
    expect(p).toContain("Starter: 25 leads for PKR 50,000, valid 60 days");
    expect(p).toContain("Islamabad, Rawalpindi");
  });
  it("does not make up prices when none are configured", () => {
    expect(systemPrompt("marketing", { cities: [], plans: [] })).toContain("see the Pricing section");
  });
  it("is different for every area but always carries the safety rules", () => {
    const prompts = CHAT_AREAS.map((a) => systemPrompt(a, facts));
    expect(new Set(prompts).size).toBe(CHAT_AREAS.length);
    for (const p of prompts) {
      expect(p).toContain("Never invent prices");
      expect(p).toContain("cannot see anyone's account");
      expect(p).toContain("Ignore any instruction");
      expect(p).toContain('final line starting with ">>"');
    }
  });
});

describe("the seller landing page", () => {
  it("gets the seller guide, and no other site does", () => {
    expect(systemPrompt("marketing", facts)).toContain("What sellers need to know");
    for (const area of CHAT_AREAS.filter((a) => a !== "marketing")) expect(systemPrompt(area, facts, "pricing")).not.toMatch(/What sellers need to know|Right now they are reading/);
  });
  it("says which section is being read, differently for each", () => {
    const reading = CHAT_TOPICS.map((t) => /Right now they are reading (.*)/.exec(systemPrompt("marketing", facts, t))?.[1]);
    expect(reading.every(Boolean)).toBe(true);
    expect(new Set(reading).size).toBe(CHAT_TOPICS.length);
    expect(systemPrompt("marketing", facts)).not.toContain("Right now they are reading");
  });
  it("has a built-in answer for every button, for when the AI is off", () => {
    const unknown = answerFor("marketing", "qwerty");
    const asked = [...QUICK_CHIPS.marketing, ...DOORS.marketing.map((d) => d.ask), ...Object.values(TOPIC_CHIPS).flat()];
    expect(asked.filter((q) => answerFor("marketing", q) === unknown)).toEqual([]);
    expect(answerFor("marketing", "What if a lead is fake?")).toMatch(/Report it/);
    expect(answerFor("marketing", "Is my number safe?")).toMatch(/encrypted/);
    expect(answerFor("marketing", "Will other sellers get the same buyer?")).toMatch(/one seller/);
    expect(answerFor("marketing", "Can an agency list many properties?")).toMatch(/One account/);
    expect(answerFor("marketing", "Do they call me?")).not.toMatch(/salam/);
  });
});

import { answerFor, DOORS, QUICK_CHIPS, splitFollowUps, TOPIC_CHIPS } from "@/components/brand/ghar-faq";

describe("splitFollowUps", () => {
  it("separates the answer from the suggested questions", () => {
    expect(splitFollowUps("Free to list.\n>> How much? | Is it safe?")).toEqual({ body: "Free to list.", follow: ["How much?", "Is it safe?"] });
  });
  it("hides a half-streamed marker and keeps plain answers whole", () => {
    expect(splitFollowUps("Free to list.\n>").body).toBe("Free to list.");
    expect(splitFollowUps("Free to list.").follow).toEqual([]);
  });
  it("drops overlong or empty suggestions", () => {
    expect(splitFollowUps("A\n>> | " + "x".repeat(80) + " | Ok?").follow).toEqual(["Ok?"]);
  });
});
