import "server-only";
import { CHAT_LIMITS, type ChatArea, type ChatTopic, type ChatTurn } from "@/lib/chatbot";
import { streamChat } from "@/server/integrations/gemini";
import { activePlans, activeRegions } from "@/server/modules/catalog/service";
import { systemPrompt, type ChatFacts } from "./prompt";

async function facts(): Promise<ChatFacts> {
  const [regions, plans] = await Promise.all([activeRegions().catch(() => []), activePlans().catch(() => [])]);
  return {
    cities: regions.map((r) => r.name),
    plans: plans.map((p) => ({ name: p.name, leads: p.leadCount, pricePkr: Number(p.pricePkr).toLocaleString("en-PK"), days: p.deliveryDays })),
  };
}

/** Streams the reply, or returns null when AI is not configured (the bubble then uses its built-in rules). */
export async function chatStream(area: ChatArea, turns: ChatTurn[], topic?: ChatTopic): Promise<AsyncIterable<string> | null> {
  const history = turns.slice(-CHAT_LIMITS.historyMessages);
  return streamChat(systemPrompt(area, await facts(), topic), history);
}
