import type { Metadata } from "next";
import { SignInPage } from "@/features/buyer/components/SignInPage";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: true } };

/** Buyers have no password: signing in and signing up are the same phone check. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <SignInPage title="Sign in with your phone" next={(await searchParams).next} />;
}
