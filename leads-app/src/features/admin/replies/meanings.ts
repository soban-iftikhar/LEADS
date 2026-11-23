/** The five readings of a reply and what the button does for each (client-safe). */
export const MEANING_OPTIONS = [
  { value: "interested", label: "Interested", action: "Deliver lead", done: "Lead delivered" },
  { value: "question", label: "Question", action: "Let AI answer", done: "The AI will answer" },
  { value: "later", label: "Not now", action: "Follow up in 30 days", done: "Follow-up set for 30 days" },
  { value: "not_interested", label: "Not interested", action: "Save", done: "Saved" },
  { value: "stop", label: "Stop messaging", action: "Stop messaging them", done: "We won't message them again" },
] as const;

export type MeaningValue = (typeof MEANING_OPTIONS)[number]["value"];

/** The AI's guess as a starting choice. */
export const meaningFromGuess = (guess: string): MeaningValue =>
  MEANING_OPTIONS.find((o) => o.label === guess)?.value ?? "interested";
