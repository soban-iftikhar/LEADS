import "server-only";
import type { ListParams } from "@/lib/admin/resource";
import { listTeam } from "@/server/modules/admin/team";

/** `me`: the signed-in admin, who can't deactivate themselves. */
export const getTeam = (p: ListParams, me = "", take?: number) => listTeam(p, me, take);
