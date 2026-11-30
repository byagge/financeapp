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

/** Viewer may open / manage target if target is strictly below them (or is themselves). */
export function canManageUser(
  viewerRole: string | null | undefined,
  targetRole: string | null | undefined,
  viewerId: string,
  targetId: string
): boolean {
  if (viewerId === targetId) return true;
  return adminRank(viewerRole) < adminRank(targetRole);
}

export function roleLabelKey(
  role?: string | null
): "roleSuperadmin" | "roleAdmin" | "roleManager" | "roleUser" {
  if (role === "superadmin") return "roleSuperadmin";
  if (role === "admin") return "roleAdmin";
  if (role === "manager") return "roleManager";
  return "roleUser";
}
