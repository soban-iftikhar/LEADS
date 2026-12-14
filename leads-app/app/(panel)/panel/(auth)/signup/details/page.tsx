import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignupDetails } from "@/components/auth/SignupDetails";
import { signupType } from "@/lib/signup";
import { requireGuest } from "@/server/pages";

export const metadata: Metadata = { title: "Your details", robots: { index: false } };

export default async function SignupDetailsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  await requireGuest();
  const type = signupType((await searchParams).type);
  if (!type) redirect("/signup");
  return <SignupDetails kind={type.kind} />;
}
