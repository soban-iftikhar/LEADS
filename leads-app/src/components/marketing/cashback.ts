/** Leads still missing after the window, and the money back for them. The worker pays by the same rule (leads/agents/billing.py). */
export function cashback(leadCount: number, delivered: number, pricePerLeadPkr: number) {
  const missing = Math.max(0, leadCount - Math.max(0, delivered));
  return { missing, amount: missing * pricePerLeadPkr };
}
