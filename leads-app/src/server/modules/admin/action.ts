import "server-only";
import type { z } from "zod";
import { failed, type ActionResult } from "@/lib/admin/action-result";
import type { Permission } from "@/lib/access/modules";
import { AppError } from "@/server/http/errors";
import { requireAdminActor, type AdminActor } from "./guard";

/**
 * Server action body shared by every staff mutation, in order: zod → permission → service.
 * `permission` may depend on the input (e.g. which list a row is archived from).
 * Known errors become a safe sentence; anything else is logged and answered generically.
 */
export function adminAction<S extends z.ZodType, T = undefined>(
  schema: S,
  permission: Permission | ((input: z.infer<S>) => Permission),
  run: (input: z.infer<S>, actor: AdminActor) => Promise<ActionResult<T>>,
) {
  return async (raw: unknown): Promise<ActionResult<T>> => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
      return failed("Please check the highlighted fields.", fieldErrors);
    }
    try {
      const needed = typeof permission === "function" ? permission(parsed.data) : permission;
      return await run(parsed.data, await requireAdminActor(needed));
    } catch (e) {
      if (e instanceof AppError) return failed(e.message, e.errors ?? undefined);
      const db = databaseClash(e);
      if (db) return failed(db.message, db.fields);
      console.error("[admin] action failed:", e);
      return failed("Something went wrong. Please try again.");
    }
  };
}

/** Column names in Prisma's error, as the form's field keys (phone_hash -> phone, region_id -> regionId). */
function fieldsOf(target: unknown): string[] {
  const raw = Array.isArray(target) ? target : typeof target === "string" ? [target] : [];
  return raw.map((c) => String(c).replace(/_(hash|enc)$/, "").replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase()));
}

/**
 * Two people saving at once can still trip a constraint the service checked a moment before.
 * These become a sentence the form can show, not "something went wrong".
 */
function databaseClash(e: unknown): { message: string; fields?: Record<string, string> } | null {
  const err = e as { code?: string; meta?: { target?: unknown; field_name?: unknown } } | null;
  switch (err?.code) {
    case "P2002": {
      const message = "Something with these details already exists (it may be on the Deleted tab).";
      const fields = fieldsOf(err.meta?.target).filter((f) => f !== "id");
      return { message, fields: Object.fromEntries(fields.map((f) => [f, "Already in use"])) };
    }
    case "P2003":
      return { message: "Something this links to was removed a moment ago. Reload the page and pick again." };
    case "P2025":
      return { message: "This record was changed or removed by someone else. Reload the page and try again." };
    default:
      return null;
  }
}
