import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { env } from "@/server/env";
import { storedKey } from "./stored-key";

let client: { key: string; ai: GoogleGenAI } | undefined;

// The key saved in the admin panel first, else the environment's. Created on first use, so importing
// this module needs no key (build, tests).
async function gemini(): Promise<GoogleGenAI | null> {
  const key = (await storedKey("gemini")) ?? env().GEMINI_API_KEY;
  if (!key) return null;
  if (client?.key !== key) client = { key, ai: new GoogleGenAI({ apiKey: key }) };
  return client.ai;
}

const reply = z.object({ description: z.string().min(1).max(4000), category: z.enum(["HOUSE", "PLOT", "FLAT", "COMMERCIAL"]) });
export type DescriptionSuggestion = z.infer<typeof reply>;

/**
 * A clearer rewrite of an owner's description, and the category the text fits best. Never adds
 * facts. Returns null when AI is not configured or the answer is unusable; callers then keep the
 * owner's own text.
 */
export async function suggestDescription(input: { title: string; category: string; locality: string; description: string }): Promise<DescriptionSuggestion | null> {
  const ai = await gemini();
  if (!ai) return null;
  const prompt = `You improve property listings on a Pakistani real estate site.

Listing: ${JSON.stringify(input)}

Rewrite "description" to be clear and appealing to buyers, in plain English, under 120 words.
Use only facts present in the input; never invent rooms, amenities, prices or places.
Pick the category that fits best: HOUSE, PLOT, FLAT or COMMERCIAL.
Answer with JSON only: {"description": string, "category": string}`;
  try {
    const result = await ai.models.generateContent({ model: env().GEMINI_MODEL, contents: prompt, config: { responseMimeType: "application/json" } });
    const parsed = reply.safeParse(JSON.parse((result.text ?? "").trim()));
    return parsed.success ? parsed.data : null;
  } catch (e) {
    console.error("[gemini] description suggestion failed:", String(e).slice(0, 300));
    return null;
  }
}

const adDraft = z.object({
  description: z.string().min(1).max(3000),
  type: z.string().max(40).nullish(),
  bedrooms: z.number().int().min(0).max(30).nullish(),
  bathrooms: z.number().int().min(0).max(30).nullish(),
  corner: z.boolean().nullish(),
  parkFacing: z.boolean().nullish(),
});
export type AdDraft = z.infer<typeof adDraft>;

export type AdFacts = {
  title: string;
  description: string;
  /** Our form type: HOUSE, FLAT, PLOT or COMMERCIAL. */
  form: string;
  /** The property types that form type offers; the answer picks one. */
  types: string[];
  city: string;
  area: string;
  size: string;
  price: string;
  bedrooms: number | null;
  bathrooms: number | null;
  features: string[];
};

/**
 * A seller's portal ad written as our listing (DR-59): the ad's own facts in clear English with no
 * way to reach the advertiser, and the property type that fits. Never adds facts. Null when AI is
 * not configured or the answer is unusable; the caller then uses the ad's own text, cleaned.
 */
export async function draftFromAd(facts: AdFacts): Promise<AdDraft | null> {
  const ai = await gemini();
  if (!ai) return null;
  const prompt = `You turn a property ad from a Pakistani portal into a listing on our property site.

Ad: ${JSON.stringify(facts)}

Write "description" for buyers: the ad's own facts in clear, plain English, 60 to 150 words, in short paragraphs.
Leave out phone numbers, emails, links, names of people, agencies or agents, and every line telling buyers how to reach the advertiser.
Never invent facts: no rooms, features, prices, sizes or places the ad does not state.
Pick "type": the one value from "types" that fits the ad best.
Set "bedrooms" and "bathrooms" only when the ad states them, else null.
Set "corner" or "parkFacing" to true only when the ad says so, else null.
Answer with JSON only: {"description": string, "type": string, "bedrooms": number|null, "bathrooms": number|null, "corner": boolean|null, "parkFacing": boolean|null}`;
  try {
    const result = await ai.models.generateContent({
      model: env().GEMINI_MODEL,
      contents: prompt,
      config: { responseMimeType: "application/json", temperature: 0.3, abortSignal: AbortSignal.timeout(25_000) },
    });
    const parsed = adDraft.safeParse(JSON.parse((result.text ?? "").trim()));
    return parsed.success ? parsed.data : null;
  } catch (e) {
    console.error("[gemini] ad draft failed:", String(e).slice(0, 300));
    return null;
  }
}

const CHAT_BACKUP_MODEL = "gemini-3.1-flash-lite";

/**
 * A streamed chat reply. Null when AI is not configured. Models are tried in order; a model that
 * fails or stalls before its first word is skipped, so one overloaded model never shows as an
 * error. Once words have gone out, a failure just ends the stream and the caller keeps what arrived.
 */
export async function streamChat(system: string, turns: { role: "user" | "model"; text: string }[]): Promise<AsyncIterable<string> | null> {
  const ai = await gemini();
  if (!ai || !turns.length) return null;
  const contents = turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] }));
  const { GEMINI_CHAT_MODEL, GEMINI_MODEL } = env();
  const models = [...new Set([GEMINI_CHAT_MODEL, GEMINI_MODEL, CHAT_BACKUP_MODEL])];
  return (async function* () {
    let lastError: unknown;
    for (const model of models) {
      let sent = false;
      try {
        const stream = await ai.models.generateContentStream({
          model,
          contents,
          config: { systemInstruction: system, temperature: 0.4, maxOutputTokens: 600, abortSignal: AbortSignal.timeout(12_000) },
        });
        for await (const chunk of stream) {
          if (!chunk.text) continue;
          sent = true;
          yield chunk.text;
        }
        if (sent) return;
      } catch (e) {
        lastError = e;
        console.error(`[gemini] chat on ${model} failed:`, String(e).slice(0, 200));
        if (sent) return;
      }
    }
    throw lastError ?? new Error("no model answered");
  })();
}
