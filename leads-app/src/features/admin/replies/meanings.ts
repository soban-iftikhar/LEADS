/** The five readings of a reply and what the button does for each (client-safe). */
export const MEANING_OPTIONS = [
  { value: "interested", label: "Interested", action: "Deliver lead", done: "Lead delivered" },
  { value: "question", label: "Question", action: "Let AI answer", done: "The AI will answer" },
  { value: "later", label: "Not now", action: "Follow up in 30 days", done: "Follow-up set for 30 days" },
  { value: "not_interested", label: "Not interested", action: "Save", done: "Saved" },
  { value: "stop", label: "Stop messaging", action: "Stop messaging them", done: "We won't message them again" },
] as const;

/**
 * A seller we invited (DR-59): a yes makes their listing from their portal ad; a question is
 * answered by a person on WhatsApp, so it is only marked handled.
 */
export const SELLER_OPTIONS = [
  { value: "interested", label: "Interested", action: "Make their listing", done: "Listing made" },
  { value: "question", label: "Question", action: "I'll answer on WhatsApp", done: "Marked handled" },
  { value: "not_interested", label: "Not interested", action: "Save", done: "Saved" },
  { value: "stop", label: "Stop messaging", action: "Stop messaging them", done: "We won't message them again" },
] as const;

export type MeaningValue = (typeof MEANING_OPTIONS)[number]["value"];

export const optionsFor = (seller: boolean) => (seller ? SELLER_OPTIONS : MEANING_OPTIONS);

/** The AI's guess as a starting choice; for a seller anything unclear starts as a question (it changes nothing). */
export const meaningFromGuess = (guess: string, seller = false): MeaningValue =>
  optionsFor(seller).find((o) => o.label === guess)?.value ?? (seller ? "question" : "interested");
