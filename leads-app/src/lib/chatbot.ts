/** Shared by the chat bubble (browser) and the chatbot endpoint (server). */
export const CHAT_AREAS = ["marketing", "auth", "app", "buyer"] as const;
export type ChatArea = (typeof CHAT_AREAS)[number];

/** The part of the seller landing page the visitor is reading (its `data-topic`), so Ghar can answer in context. */
export const CHAT_TOPICS = ["start", "how", "problem", "lead", "pricing", "promise", "agencies", "questions"] as const;
export type ChatTopic = (typeof CHAT_TOPICS)[number];
export const isChatTopic = (v: unknown): v is ChatTopic => CHAT_TOPICS.includes(v as ChatTopic);

export const CHAT_LIMITS = { messageChars: 400, historyMessages: 8 } as const;

export type ChatTurn = { role: "user" | "model"; text: string };
