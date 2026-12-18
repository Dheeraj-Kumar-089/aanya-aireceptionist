import { supabase } from "@/integrations/supabase/client";

export type TeamRole = "Master Admin" | "Metrics Team" | "Instructors/Coaches";
export type OrganizationAccess = { organizationId: string; roles: TeamRole[]; isOwner: boolean };

export async function getOrganizationAccess(userId: string): Promise<OrganizationAccess | null> {
  const owned = await supabase.from("organizations").select("id").eq("owner_user_id", userId).limit(1).maybeSingle();
  if (owned.error) throw owned.error;
  if (owned.data) return { organizationId: owned.data.id, roles: ["Master Admin", "Metrics Team", "Instructors/Coaches"], isOwner: true };

  const membership = await supabase.from("team_members").select("organization_id,role,roles").eq("user_id", userId).limit(1).maybeSingle();
  if (membership.error) throw membership.error;
  if (!membership.data) return null;
  const roles = membership.data.roles?.length ? membership.data.roles : [membership.data.role];
  return { organizationId: membership.data.organization_id, roles: roles as TeamRole[], isOwner: false };
}
