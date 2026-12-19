import { z } from "zod";
import { normalHex, themeProblems, type BrandTheme } from "@/lib/brand-theme";

const color = z.string().transform((v, ctx) => {
  const hex = normalHex(v);
  if (!hex) ctx.addIssue({ code: "custom", message: "Write a colour like #F2C230" });
  return hex ?? z.NEVER;
});

/** Two colours that work together: every text on them stays readable. */
export const themeSchema = z.object({ primary: color, secondary: color }).superRefine((theme: BrandTheme, ctx) => {
  for (const [field, message] of Object.entries(themeProblems(theme))) ctx.addIssue({ code: "custom", path: [field], message });
});
