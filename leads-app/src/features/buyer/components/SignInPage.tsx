import Link from "next/link";
import { safeNext } from "@/lib/redirects";
import { siteUrl } from "@/lib/sites";
import { SignIn } from "./SignIn";

export function SignInPage({ title, next }: { title: string; next?: string }) {
  return (
    <div className="b-wrap b-pane">
      <div className="b-auth">
        <h1>{title}</h1>
        <SignIn next={safeNext(next, "/saved")} />
        <p className="b-muted">
          Selling a property?{" "}
          <Link href={siteUrl("panel", "/login")} className="b-lnk">
            Sign in to the seller panel
          </Link>
        </p>
      </div>
    </div>
  );
}
