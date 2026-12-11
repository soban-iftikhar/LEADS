import { redirect } from "next/navigation";
import { NoAccess } from "@/components/site/NoAccess";
import { homeFor } from "@/features/admin/shell/nav";
import { actorOf, needsSecondStep } from "@/server/access";
import { currentAuth } from "@/server/auth/current";

// app.leads.pk/ → the signed-in user's home: staff land on the first console screen their
// permissions open (or "No access yet"), customers on their overview; signed out → /login.
// Pages that refuse a permission redirect here, so this must never send someone back to one.
export default async function PanelHome() {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.kind !== "STAFF") redirect("/dashboard");
  if (needsSecondStep(auth)) redirect("/admin/login");
  const home = homeFor((await actorOf(auth)).grants);
  if (!home) return <NoAccess />;
  redirect(home);
}
