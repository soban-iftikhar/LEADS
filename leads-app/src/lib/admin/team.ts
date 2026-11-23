/** Admin team roles (users.admin_role). */
export const ADMIN_ROLES = { SUPER_ADMIN: "Super admin", REVIEWER: "Reviewer", OPERATOR: "Operator" } as const;
export type AdminRole = keyof typeof ADMIN_ROLES;

export const adminRoleLabel = (r: string | null | undefined) => (r && r in ADMIN_ROLES ? ADMIN_ROLES[r as AdminRole] : "Admin");
