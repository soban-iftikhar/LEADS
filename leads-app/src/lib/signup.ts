import type { IconName } from "@/components/ui/icons";
import type { CustomerKind } from "@/types/api";

/** The account types people sign up as (DR-48). The slug is the one in /signup?type=. */
export const SIGNUP_TYPES: { kind: CustomerKind; slug: "owner" | "agent" | "agency"; title: string; as: string; text: string; icon: IconName }[] = [
  { kind: "OWNER", slug: "owner", title: "Owner", as: "an owner", text: "I'm selling my own house or plot.", icon: "house" },
  { kind: "AGENT", slug: "agent", title: "Agent", as: "an agent", text: "I sell properties for owners, on my own.", icon: "user" },
  { kind: "AGENCY", slug: "agency", title: "Agency", as: "an agency", text: "We have an office and list for many clients.", icon: "bank" },
];

export type SignupSlug = (typeof SIGNUP_TYPES)[number]["slug"];

/** Reads ?type=. Old links say "seller" for an owner. */
export function signupType(value: string | null | undefined) {
  return SIGNUP_TYPES.find((t) => t.slug === (value === "seller" ? "owner" : value)) ?? null;
}

export const signupTypeOf = (kind: CustomerKind) => SIGNUP_TYPES.find((t) => t.kind === kind)!;
