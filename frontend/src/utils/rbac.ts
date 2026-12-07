import { User } from '../types';

/**
 * Centralized Role-Based Access Control (RBAC) helpers for CivicGrid.
 * Always paired with backend FastAPI / SQLite enforcement — UI checks alone are never relied upon.
 */

export function getActiveUserId(user: User | null | undefined): string | null {
  if (!user || !user.username || user.username.toLowerCase() === 'guest') {
    return null;
  }
  return (user.user_id || user.username).trim().toLowerCase();
}

export function isAuthenticatedUser(user: User | null | undefined): boolean {
  return getActiveUserId(user) !== null;
}

export function isAdminRole(user: User | null | undefined): boolean {
  return (user?.role || '').toUpperCase() === 'SYSADMIN';
}

export function isExecRole(user: User | null | undefined): boolean {
  const role = (user?.role || '').toUpperCase();
  return role === 'EXEC' || role.startsWith('EXEC_');
}

export function isApproverRole(user: User | null | undefined): boolean {
  const role = (user?.role || '').toUpperCase();
  return role === 'ECNEC' || role === 'MOP';
}

export function isCitizenRole(user: User | null | undefined): boolean {
  if (!user) return true;
  const role = (user.role || 'APP').toUpperCase();
  return role === 'APP' || role === 'CITIZEN' || (user.username || '').toLowerCase() === 'guest';
}

/**
 * Proposal Permissions
 */
export function canCreateProposal(user: User | null | undefined): boolean {
  return isAuthenticatedUser(user) && (isAdminRole(user) || isExecRole(user));
}

export function canEditProposal(user: User | null | undefined): boolean {
  return isAuthenticatedUser(user) && (isAdminRole(user) || isExecRole(user));
}

export function canDeleteProposal(user: User | null | undefined): boolean {
  return isAuthenticatedUser(user) && (isAdminRole(user) || isExecRole(user));
}

export function canManageProposalStatus(user: User | null | undefined): boolean {
  return isAuthenticatedUser(user) && (isAdminRole(user) || isExecRole(user) || isApproverRole(user));
}

export function canApproveOrRejectProposal(
  user: User | null | undefined,
  proposalCost?: number
): boolean {
  if (!isAuthenticatedUser(user)) return false;
  const role = (user?.role || '').toUpperCase();
  if (role === 'SYSADMIN') return true;
  if (role === 'ECNEC') return proposalCost === undefined || proposalCost > 50;
  if (role === 'MOP') return proposalCost === undefined || proposalCost <= 50;
  return false;
}

export function canRateProposal(user: User | null | undefined): boolean {
  // Requires an authenticated non-guest account
  return isAuthenticatedUser(user);
}

export function canAccessAdminConsole(user: User | null | undefined): boolean {
  return isAuthenticatedUser(user) && isAdminRole(user);
}

export function canAccessProgressDesk(user: User | null | undefined): boolean {
  return isAuthenticatedUser(user) && (isAdminRole(user) || isExecRole(user));
}

export function canAccessApprovalsPortal(user: User | null | undefined): boolean {
  return isAuthenticatedUser(user) && (isAdminRole(user) || isApproverRole(user) || isExecRole(user));
}

export function canManageTenders(user: User | null | undefined): boolean {
  return isAuthenticatedUser(user) && (isAdminRole(user) || isExecRole(user));
}

export function canManageAdpReleases(user: User | null | undefined): boolean {
  return isAuthenticatedUser(user) && (isAdminRole(user) || isExecRole(user) || isApproverRole(user));
}

export function canUpdateCivicIssueStatus(user: User | null | undefined): boolean {
  return isAuthenticatedUser(user) && (isAdminRole(user) || isExecRole(user) || isApproverRole(user));
}

export function canUpdateProposalCompliance(user: User | null | undefined): boolean {
  return isAuthenticatedUser(user) && (isAdminRole(user) || isExecRole(user) || isApproverRole(user));
}

export function getAllowedStatusTransitions(user: User | null | undefined): string[] {
  if (isAdminRole(user)) {
    return ['Pending', 'Under Review', 'Revision Requested', 'Approved', 'Rejected', 'Withdrawn'];
  }
  if (isApproverRole(user)) {
    return ['Pending', 'Under Review', 'Revision Requested', 'Approved', 'Rejected'];
  }
  if (isExecRole(user)) {
    return ['Pending', 'Under Review', 'Revision Requested', 'Withdrawn'];
  }
  return [];
}
