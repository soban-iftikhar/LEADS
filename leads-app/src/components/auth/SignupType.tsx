"use client";

import Link from "next/link";
import { useState } from "react";
import { googleHref } from "@/lib/api";
import { signupTypeOf } from "@/lib/signup";
import type { CustomerKind } from "@/types/api";
import { KindCards } from "./KindCards";
import { AuthTabs, GoogleButton, Stepper } from "./parts";

/** Signup step 1: who is signing up. */
export function SignupType({ initial, google }: { initial: CustomerKind; google: boolean }) {
  const [kind, setKind] = useState(initial);
  const type = signupTypeOf(kind);
  return (
    <div className="fcard">
      <AuthTabs active="signup" />
      <Stepper step={0} />
      <div className="view">
        <h1 className="ttl">Who&apos;s listing?</h1>
        <p className="sub">Pick one. It can&apos;t be changed later.</p>
        <KindCards value={kind} onChange={setKind} />
        <Link href={`/signup/details?type=${type.slug}`} className="btn b-m full" style={{ marginTop: 26 }}>
          Continue as {type.as}
        </Link>
        {google && (
          <div className="fields" style={{ marginTop: 18 }}>
            <div className="or" role="separator">
              or
            </div>
            <GoogleButton href={googleHref({ type: type.slug })} label={`Sign up with Google as ${type.as}`} dividerAfter={false} />
          </div>
        )}
        <p className="foot">
          Already have an account?{" "}
          <Link href="/login" className="lnk">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
