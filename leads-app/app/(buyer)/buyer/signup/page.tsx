import type { Metadata } from "next";
import { SignInPage } from "@/features/buyer/components/SignInPage";

export const metadata: Metadata = { title: "Create your account", robots: { index: false, follow: true } };

/** Buyers have no password: signing in and signing up are the same phone check. */
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <SignInPage title="Create your buyer account" next={(await searchParams).next} />;
}
