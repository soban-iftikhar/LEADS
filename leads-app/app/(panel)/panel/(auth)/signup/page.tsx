import type { Metadata } from "next";
import { SignupType } from "@/components/auth/SignupType";
import { signupType } from "@/lib/signup";
import { requireGuest } from "@/server/pages";
import { googleEnabled } from "@/server/auth/google";

export const metadata: Metadata = { title: "Create account", robots: { index: false } };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  await requireGuest();
  const { type } = await searchParams;
  return <SignupType initial={signupType(type)?.kind ?? "OWNER"} google={googleEnabled()} />;
}
