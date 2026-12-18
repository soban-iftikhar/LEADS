// An ad's own words without the ways to reach the person who wrote it, or who they are. Used for
// listings made from a seller's portal ad (DR-59) and by the demo seeds.

const ASK = String.raw`(?:call|contact|dm|whats\s?app|inbox)`;
const LEAD = String.raw`(?:(?:interested people can|serious buyers\b[^.!?\n]{0,60}|for (?:any|more|further|price|visits?|details)\b[^.!?\n]{0,70}|so|feel free to|kindly|please|you can|more information)[\s,]*)*`;

const CUT: RegExp[] = [
  /\babout us\b[\s\S]*$/i, // the agency's own introduction
  /^RAJA Property\s*/i,
  /\[redacted phone number\]|\[phone\]|\[email\]/gi,
  /https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+/gi,
  /\[?(?:\+92|\b0)\s?3[-+*_.\s\d]{8,}\d\]?/g, // mobile numbers, also spaced, dashed or starred out
  new RegExp(String.raw`${LEAD}\b${ASK}\b[^.!?\n]{0,110}(?:[.!?]+|$)`, "gi"),
  new RegExp(String.raw`\b${ASK}\b(?: us| me)?(?: for| on)?(?: more| further)?(?: details?| info(?:rmation)?)?(?: [A-Z]{2,4}\b)?`, "g"),
  /\bCALL FOR MORE DETAILS(?: [A-Z]{2,4}\b)?/g,
];

export function cleanAdText(raw: string): string {
  return CUT.reduce((t, re) => t.replace(re, " "), raw.replace(/\r/g, ""))
    .replace(/(?:\s*\|\s*)+$/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^[\s.,!|]+|[\s,|*]+$/g, "");
}

/** True when the text still names the advertiser or a way to reach them. */
export const reachesAdvertiser = (text: string) => /\b(?:call|contact|whats\s?app|realtors?|google|goo|facebook|estate tune|web ?form|provided contacts)\b|(?:\d[-+*_.\s]*){11,}/i.test(text);
