import { redirect } from "next/navigation";
import { currentAuth } from "@/server/auth/current";

// app.leads.pk/ → the signed-in user's home. Staff land on the console, everyone else on their
// overview; signed out → /login.
export default async function PanelHome(): Promise<never> {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  redirect(auth.user.role === "ADMIN" ? "/admin" : "/dashboard");
}
