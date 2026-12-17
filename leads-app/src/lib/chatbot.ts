/** Shared by the chat bubble (browser) and the chatbot endpoint (server). */
export const CHAT_AREAS = ["marketing", "auth", "app", "buyer"] as const;
export type ChatArea = (typeof CHAT_AREAS)[number];

export const CHAT_LIMITS = { messageChars: 400, historyMessages: 8 } as const;

export type ChatTurn = { role: "user" | "model"; text: string };
