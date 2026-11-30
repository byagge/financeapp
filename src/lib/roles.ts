/** Hierarchy: lower rank = higher privilege. Employees are 100. */
export type AppRole = "superadmin" | "admin" | "manager" | "user";

export function adminRank(role?: string | null): number {
  switch (role) {
    case "superadmin":
      return 1;
    case "admin":
      return 2;
    case "manager":
      return 3;
    default:
      return 100;
  }
}

export function isAdminRole(role?: string | null): boolean {
  return adminRank(role) < 100;
}

/**
 * Admin list / detail: only people strictly below you.
 * - manager cannot see admin or superadmin
 * - admin cannot see superadmin
 * - peers are hidden too
 */
export function canSeeUserInAdmin(
  viewerRole: string | null | undefined,
  targetRole: string | null | undefined
): boolean {
  return adminRank(viewerRole) < adminRank(targetRole);
}

/** Same as visibility: manage/delete only subordinates. */
export function canManageUser(
  viewerRole: string | null | undefined,
  targetRole: string | null | undefined,
  viewerId: string,
  targetId: string
): boolean {
  if (viewerId === targetId) return false;
  return canSeeUserInAdmin(viewerRole, targetRole);
}

export function roleLabelKey(
  role?: string | null
): "roleSuperadmin" | "roleAdmin" | "roleManager" | "roleUser" {
  if (role === "superadmin") return "roleSuperadmin";
  if (role === "admin") return "roleAdmin";
  if (role === "manager") return "roleManager";
  return "roleUser";
}
