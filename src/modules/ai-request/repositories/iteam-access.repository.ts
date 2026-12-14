export interface ITeamAccessRepository {
  // Whether the user belongs to the team, inside its tenant
  isMember(userId: string, teamId: string, tenantId: string): Promise<boolean>;
}
