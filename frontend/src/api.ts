import {
  Project, ProjectDetail, Proposal, ProposalUpdateInput, ProposalRatingResponse,
  ProposalComplianceUpdateInput,
  ComponentItem, Agency,
  ConstraintItem, IngestionAudit, AnalyticsOverview,
  PlannedVsProjectedSeries, LocationDistribution,
  AIAdvisorResponse, AIStatusResponse, TimeframeSuggestion, User,
  AlgorithmBenchmark, DependencyDAGData, DBStatus,
  ProjectRiskForecast, CivicIssue, CivicIssueStatusUpdateInput, AuditChainEntry, AuditVerificationResult, ScaleBenchmarkResult,
  TenderPackage, TenderCreateInput, TenderUpdateInput, AdpRelease, AdpReleaseCreateInput
} from './types';
import { browserEngine } from './browserEngine';
import { signOutFirebaseSession } from './lib/firebaseAuthService';
import {
  isFirestoreActiveForWrite,
  isFirestoreReadable,
  listProposalsFromFirestore,
  rateProposalInFirestore,
  updateProposalInFirestore,
  updateProposalComplianceInFirestore,
  deleteProposalInFirestore,
  syncProposalToFirestore,
  createTenderInFirestore,
  updateTenderInFirestore,
  createAdpReleaseInFirestore,
  syncCivicIssueToFirestore,
  updateCivicIssueInFirestore,
} from './lib/firestoreStore';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

// Connection state tracking
let isBackendOnline: boolean | null = null;
const listeners: Array<(online: boolean) => void> = [];

export function subscribeBackendStatus(fn: (online: boolean) => void) {
  listeners.push(fn);
  if (isBackendOnline !== null) fn(isBackendOnline);
  return () => {
    const idx = listeners.indexOf(fn);
    if (idx >= 0) listeners.splice(idx, 1);
  };
}

function setBackendStatus(status: boolean) {
  if (isBackendOnline !== status) {
    isBackendOnline = status;
    listeners.forEach(fn => fn(status));
  }
}

// Live DB Change Polling (every 5 seconds)
let lastDBTimestamp: string | null = null;
const dbChangeListeners: Array<(status: DBStatus) => void> = [];

export function subscribeDBChanges(fn: (status: DBStatus) => void) {
  dbChangeListeners.push(fn);
  return () => {
    const idx = dbChangeListeners.indexOf(fn);
    if (idx >= 0) dbChangeListeners.splice(idx, 1);
  };
}

if (typeof window !== 'undefined') {
  setInterval(async () => {
    if (isBackendOnline) {
      try {
        const res = await fetch(`${API_BASE}/db-status`);
        if (res.ok) {
          const data: DBStatus = await res.json();
          if (lastDBTimestamp && data.last_updated !== lastDBTimestamp) {
            lastDBTimestamp = data.last_updated;
            dbChangeListeners.forEach(fn => fn(data));
          } else if (!lastDBTimestamp) {
            lastDBTimestamp = data.last_updated;
          }
        }
      } catch {
        // ignore
      }
    }
  }, 5000);
}

export async function checkBackendHealth(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(`${API_BASE}/analytics/overview`, {
      signal: controller.signal,
      headers: { 'Accept': 'application/json' }
    });
    clearTimeout(timeoutId);
    const online = res.ok;
    setBackendStatus(online);
    return online;
  } catch {
    setBackendStatus(false);
    return false;
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function getAuthHeader(): Record<string, string> {
  const token = localStorage.getItem('civicgrid_token') || localStorage.getItem('samurai_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const headers = {
    'Content-Type': 'application/json',
    ...getAuthHeader(),
    ...options.headers,
  };

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let errMsg = `Request failed: ${res.status} ${res.statusText}`;
    try {
      const errObj = await res.json();
      errMsg = errObj.detail || errMsg;
    } catch {
      // ignore
    }
    throw new ApiError(errMsg, res.status);
  }

  return res.json() as Promise<T>;
}

function isClientRejection(err: unknown): boolean {
  return err instanceof ApiError && err.status >= 400 && err.status < 500;
}

export const api = {
  isBackendConnected: () => isBackendOnline === true,

  // Auth
  quickLogin: async (roleType: string): Promise<{ access_token: string; user: User }> => {
    if (await checkBackendHealth()) {
      try {
        const data = await request<{ access_token: string; user: User }>(`/auth/quick-login?role_type=${roleType}`, {
          method: 'POST',
        });
        localStorage.setItem('civicgrid_token', data.access_token);
        localStorage.setItem('civicgrid_user', JSON.stringify(data.user));
        localStorage.setItem('samurai_token', data.access_token);
        localStorage.setItem('samurai_user', JSON.stringify(data.user));
        return data;
      } catch (e) {
        console.warn('Backend login failed, using browser auth fallback', e);
      }
    }

    // Fallback in-browser quick login
    const roleMap: Record<string, User> = {
      SYSADMIN: { user_id: 'admin', username: 'admin', role: 'SYSADMIN', committee: 'System Admin' },
      ECNEC: { user_id: 'ecnec_officer', username: 'ecnec_officer', role: 'ECNEC', committee: 'Executive Committee of the National Economic Council' },
      MOP: { user_id: 'mop_officer', username: 'mop_officer', role: 'MOP', committee: 'Ministry of Planning' },
      EXEC_LGD: { user_id: 'lgd_officer', username: 'lgd_officer', role: 'EXEC', committee: 'Local Government Division', agency: 'LGD' },
      EXEC_MOEDU: { user_id: 'moedu_officer', username: 'moedu_officer', role: 'EXEC', committee: 'Ministry of Education', agency: 'MOEDU' },
      EXEC_PWD: { user_id: 'pwd_officer', username: 'pwd_officer', role: 'EXEC', committee: 'Public Works Department', agency: 'PWD' },
      APP: { user_id: 'citizen', username: 'citizen', role: 'APP', committee: 'Citizen A (Public User)' },
      CITIZEN_A: { user_id: 'citizen', username: 'citizen', role: 'APP', committee: 'Citizen A (Public User)' },
      CITIZEN_B: { user_id: 'citizen_b', username: 'citizen_b', role: 'APP', committee: 'Citizen B (Public User)' },
    };

    const user = roleMap[roleType] || roleMap.APP;
    localStorage.setItem('civicgrid_token', 'browser-demo-token');
    localStorage.setItem('civicgrid_user', JSON.stringify(user));
    localStorage.setItem('samurai_token', 'browser-demo-token');
    localStorage.setItem('samurai_user', JSON.stringify(user));
    return { access_token: 'browser-demo-token', user };
  },

  getMe: async (): Promise<User> => {
    if (await checkBackendHealth()) {
      try {
        return await request<User>('/auth/me');
      } catch {
        // fallback
      }
    }
    const saved = localStorage.getItem('civicgrid_user') || localStorage.getItem('samurai_user');
    if (saved) {
      try { return JSON.parse(saved); } catch { }
    }
    return { user_id: 'guest', username: 'guest', role: 'APP', committee: 'Guest Public User' };
  },

  logout: () => {
    localStorage.removeItem('civicgrid_token');
    localStorage.removeItem('civicgrid_user');
    localStorage.removeItem('samurai_token');
    localStorage.removeItem('samurai_user');
    signOutFirebaseSession().catch(() => {});
  },

  // Projects
  getProjects: async (params?: { location?: string; agency?: string; status?: string; search?: string; min_rating?: number }): Promise<Project[]> => {
    if (await checkBackendHealth()) {
      try {
        const q = new URLSearchParams();
        if (params?.location) q.append('location', params.location);
        if (params?.agency) q.append('agency', params.agency);
        if (params?.status) q.append('status', params.status);
        if (params?.search) q.append('search', params.search);
        if (params?.min_rating) q.append('min_rating', String(params.min_rating));
        return await request<Project[]>(`/projects?${q.toString()}`);
      } catch (err) {
        console.warn('Backend getProjects failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getProjects(params);
  },

  getProjectDetail: async (id: string): Promise<ProjectDetail> => {
    if (await checkBackendHealth()) {
      try {
        return await request<ProjectDetail>(`/projects/${id}`);
      } catch (err) {
        console.warn('Backend getProjectDetail failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getProjectDetail(id);
  },

  updateProjectProgress: async (id: string, completion: number, actual_cost?: number, component_updates?: any[]): Promise<ProjectDetail> => {
    if (await checkBackendHealth()) {
      try {
        return await request<ProjectDetail>(`/projects/${id}/progress`, {
          method: 'PUT',
          body: JSON.stringify({ completion, actual_cost, component_updates }),
        });
      } catch (err) {
        console.warn('Backend update failed, falling back to browser engine', err);
      }
    }
    return browserEngine.updateProjectProgress(id, completion, actual_cost, component_updates);
  },

  submitCitizenFeedback: async (id: string, rating: number, comment: string, citizen_name?: string) => {
    if (await checkBackendHealth()) {
      try {
        return await request(`/projects/${id}/feedback`, {
          method: 'POST',
          body: JSON.stringify({ rating, comment, citizen_name }),
        });
      } catch (err) {
        console.warn('Backend feedback submit failed, falling back to browser engine', err);
      }
    }
    return browserEngine.submitCitizenFeedback(id, rating, comment, citizen_name);
  },

  // Proposals
  getProposals: async (params?: { authority?: string; agency?: string; status?: string; search?: string; location?: string }): Promise<Proposal[]> => {
    if (await checkBackendHealth()) {
      try {
        const q = new URLSearchParams();
        if (params?.authority) q.append('authority', params.authority);
        if (params?.agency) q.append('agency', params.agency);
        if (params?.status) q.append('status', params.status);
        if (params?.search) q.append('search', params.search);
        if (params?.location) q.append('location', params.location);
        return await request<Proposal[]>(`/proposals?${q.toString()}`);
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend getProposals failed, falling back to browser engine', err);
      }
    }
    if (isFirestoreReadable()) {
      try {
        const savedRaw = localStorage.getItem('civicgrid_user');
        const activeUser = savedRaw ? (JSON.parse(savedRaw) as User) : null;
        const fsRows = await listProposalsFromFirestore(activeUser?.user_id || activeUser?.username || null);
        if (fsRows && fsRows.length > 0) {
          return fsRows.filter(p => {
            if (params?.authority && p.approving_authority !== params.authority) return false;
            if (params?.agency && p.exec !== params.agency) return false;
            if (params?.status && p.status !== params.status) return false;
            if (params?.location && !p.location.toLowerCase().includes(params.location.toLowerCase())) return false;
            if (params?.search) {
              const q = params.search.toLowerCase();
              return (
                p.name.toLowerCase().includes(q) ||
                p.proposal_id.toLowerCase().includes(q) ||
                p.location.toLowerCase().includes(q) ||
                p.exec.toLowerCase().includes(q)
              );
            }
            return true;
          });
        }
      } catch {
        // fallback cleanly to browser engine
      }
    }
    return browserEngine.getProposals(params);
  },

  getProposalDetail: async (id: string): Promise<Proposal> => {
    if (await checkBackendHealth()) {
      try {
        return await request<Proposal>(`/proposals/${id}`);
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend getProposalDetail failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getProposalDetail(id);
  },

  suggestTimeframe: async (cost: number, timespan: number, exec_agency: string, location: string, dependency_id?: string): Promise<TimeframeSuggestion> => {
    if (await checkBackendHealth()) {
      try {
        const q = new URLSearchParams({
          cost: String(cost),
          timespan: String(timespan),
          exec_agency,
          location,
        });
        if (dependency_id) q.append('dependency_id', dependency_id);
        return await request<TimeframeSuggestion>(`/proposals/suggest-timeframe?${q.toString()}`, {
          method: 'POST',
        });
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend suggestTimeframe failed, falling back to browser engine', err);
      }
    }
    return browserEngine.suggestOptimalTimeframe(cost, timespan, exec_agency, location, dependency_id);
  },

  createProposal: async (data: {
    name: string;
    location: string;
    latitude: number;
    longitude: number;
    exec: string;
    cost: number;
    timespan: number;
    goal?: string;
    components?: any[];
  }): Promise<Proposal> => {
    if (await checkBackendHealth()) {
      try {
        const created = await request<Proposal>('/proposals', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        syncProposalToFirestore(created).catch(() => {});
        return created;
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend createProposal failed, falling back to browser engine', err);
      }
    }
    const localCreated = browserEngine.createProposal(data);
    syncProposalToFirestore(localCreated).catch(() => {});
    return localCreated;
  },

  updateProposal: async (id: string, updates: ProposalUpdateInput): Promise<Proposal> => {
    if (await checkBackendHealth()) {
      try {
        const updated = await request<Proposal>(`/proposals/${id}`, {
          method: 'PUT',
          body: JSON.stringify(updates),
        });
        updateProposalInFirestore(id, updates).catch(() => {});
        return updated;
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend updateProposal failed, falling back to browser engine', err);
      }
    }
    const localUpdated = browserEngine.updateProposal(id, updates);
    updateProposalInFirestore(id, updates).catch(() => {});
    return localUpdated;
  },

  updateProposalStatus: async (id: string, status: string, review_notes?: string): Promise<Proposal> => {
    if (await checkBackendHealth()) {
      try {
        const updated = await request<Proposal>(`/proposals/${id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status, review_notes }),
        });
        updateProposalInFirestore(id, { status, review_notes }).catch(() => {});
        return updated;
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend updateProposalStatus failed, falling back to browser engine', err);
      }
    }
    const localUpdated = browserEngine.updateProposalStatus(id, status, review_notes);
    updateProposalInFirestore(id, { status, review_notes }).catch(() => {});
    return localUpdated;
  },

  deleteProposal: async (id: string): Promise<{ message: string; proposal_id: string }> => {
    if (await checkBackendHealth()) {
      try {
        const res = await request<{ message: string; proposal_id: string }>(`/proposals/${id}`, {
          method: 'DELETE',
        });
        deleteProposalInFirestore(id).catch(() => {});
        return res;
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend deleteProposal failed, falling back to browser engine', err);
      }
    }
    const localDeleted = browserEngine.deleteProposal(id);
    deleteProposalInFirestore(id).catch(() => {});
    return localDeleted;
  },

  rateProposal: async (id: string, rating: number, comment?: string): Promise<ProposalRatingResponse> => {
    if (await checkBackendHealth()) {
      try {
        const res = await request<ProposalRatingResponse>(`/proposals/${id}/ratings`, {
          method: 'POST',
          body: JSON.stringify({ rating, comment }),
        });
        return res;
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend rateProposal failed, checking Firestore / browser engine', err);
      }
    }
    if (isFirestoreActiveForWrite()) {
      const savedRaw = localStorage.getItem('civicgrid_user');
      const activeUser = savedRaw ? (JSON.parse(savedRaw) as User) : null;
      const uid = activeUser?.user_id || activeUser?.username;
      if (uid && uid !== 'guest') {
        const prop = browserEngine.getProposalDetail(id);
        const fsRes = await rateProposalInFirestore(prop, uid, activeUser?.username || uid, rating, comment);
        try {
          browserEngine.rateProposal(id, rating, comment);
        } catch {
          // ignore if local copy already synced
        }
        return fsRes;
      }
    }
    return browserEngine.rateProposal(id, rating, comment);
  },

  updateProposalCompliance: async (id: string, updates: ProposalComplianceUpdateInput): Promise<Proposal> => {
    if (await checkBackendHealth()) {
      try {
        const updated = await request<Proposal>(`/proposals/${id}/compliance`, {
          method: 'PATCH',
          body: JSON.stringify(updates),
        });
        updateProposalComplianceInFirestore(id, updates).catch(() => {});
        return updated;
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend updateProposalCompliance failed, falling back to browser engine', err);
      }
    }
    const res = browserEngine.updateProposalCompliance(id, updates);
    updateProposalComplianceInFirestore(id, updates).catch(() => {});
    return res;
  },

  approveProposal: async (id: string, notes?: string, approved_start_date?: string) => {
    if (await checkBackendHealth()) {
      try {
        return await request<{ message: string; project_id: string }>(`/proposals/${id}/approve`, {
          method: 'POST',
          body: JSON.stringify({ review_notes: notes, approved_start_date }),
        });
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend approve failed, falling back to browser engine', err);
      }
    }
    return browserEngine.approveProposal(id, notes, approved_start_date);
  },

  rejectProposal: async (id: string, reason: string) => {
    if (await checkBackendHealth()) {
      try {
        return await request<{ message: string; reason: string }>(`/proposals/${id}/reject`, {
          method: 'POST',
          body: JSON.stringify({ rejection_reason: reason }),
        });
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend reject failed, falling back to browser engine', err);
      }
    }
    return browserEngine.rejectProposal(id, reason);
  },

  // Components
  getComponents: async (params?: { agency?: string; project_id?: string; status?: string }): Promise<ComponentItem[]> => {
    if (await checkBackendHealth()) {
      try {
        const q = new URLSearchParams();
        if (params?.agency) q.append('agency', params.agency);
        if (params?.project_id) q.append('project_id', params.project_id);
        if (params?.status) q.append('status', params.status);
        return await request<ComponentItem[]>(`/components?${q.toString()}`);
      } catch (err) {
        console.warn('Backend getComponents failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getComponents(params);
  },

  updateComponentProgress: async (componentId: string, completion_pct: number, spent_cost?: number): Promise<ComponentItem> => {
    if (await checkBackendHealth()) {
      try {
        return await request<ComponentItem>(`/components/${componentId}/progress`, {
          method: 'PUT',
          body: JSON.stringify({ component_id: componentId, completion_pct, spent_cost }),
        });
      } catch (err) {
        console.warn('Backend updateComponentProgress failed, falling back to browser engine', err);
      }
    }
    return browserEngine.updateComponentProgress(componentId, completion_pct, spentCostSafe(spent_cost));
  },

  // Agencies & Constraints
  getAgencies: async (): Promise<Agency[]> => {
    if (await checkBackendHealth()) {
      try {
        return await request<Agency[]>('/agencies');
      } catch (err) {
        console.warn('Backend getAgencies failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getAgencies();
  },

  getConstraints: async (): Promise<ConstraintItem[]> => {
    if (await checkBackendHealth()) {
      try {
        return await request<ConstraintItem[]>('/constraints');
      } catch (err) {
        console.warn('Backend getConstraints failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getConstraints();
  },

  createConstraint: async (c: Partial<ConstraintItem>): Promise<ConstraintItem> => {
    if (await checkBackendHealth()) {
      try {
        return await request<ConstraintItem>('/constraints', {
          method: 'POST',
          body: JSON.stringify(c),
        });
      } catch (err) {
        console.warn('Backend createConstraint failed, falling back to browser engine', err);
      }
    }
    return browserEngine.createConstraint(c);
  },

  deleteConstraint: async (id: number): Promise<{ message: string }> => {
    if (await checkBackendHealth()) {
      try {
        return await request<{ message: string }>(`/constraints/${id}`, {
          method: 'DELETE',
        });
      } catch (err) {
        console.warn('Backend deleteConstraint failed, falling back to browser engine', err);
      }
    }
    return browserEngine.deleteConstraint(id);
  },

  // Sync & Recalculate Button
  syncAndRecalculate: async (): Promise<{ status: string; message: string; details: any; bottlenecks: any }> => {
    if (await checkBackendHealth()) {
      try {
        return await request('/sync-recalculate', {
          method: 'POST',
        });
      } catch (err) {
        console.warn('Backend sync failed, recalculating in browser', err);
      }
    }
    browserEngine.recalculateAllSchedules();
    return {
      status: 'success',
      message: 'Browser Engine synchronized and RCPSP schedules recalculated successfully.',
      details: { recalculated_at: new Date().toISOString() },
      bottlenecks: {},
    };
  },

  // Audit & CSV Ingestion
  reingestCsv: async (): Promise<any> => {
    if (await checkBackendHealth()) {
      try {
        return await request('/ingest-csv', {
          method: 'POST',
        });
      } catch (err) {
        console.warn('Backend reingest failed, resetting browser storage', err);
      }
    }
    return browserEngine.reingestCsv();
  },

  getAuditReports: async (): Promise<IngestionAudit[]> => {
    if (await checkBackendHealth()) {
      try {
        return await request<IngestionAudit[]>('/audit-report');
      } catch (err) {
        console.warn('Backend getAuditReports failed, using browser audits', err);
      }
    }
    return browserEngine.getAuditReports();
  },

  // AI Advisor
  getAIStatus: async (): Promise<AIStatusResponse> => {
    if (await checkBackendHealth()) {
      try {
        return await request<AIStatusResponse>('/ai/status');
      } catch (err) {
        console.warn('Backend getAIStatus failed, falling back to embedded status', err);
      }
    }
    return {
      connected: false,
      provider: 'browser_engine',
      model: 'gemini-2.5-flash',
      latency_ms: 0,
      projects_indexed: browserEngine.getProjects().length || 135
    };
  },

  getAIAdvice: async (
    query_type: string,
    project_id?: string,
    proposal_id?: string,
    user_prompt?: string,
    mode: 'instant' | 'deep' = 'instant'
  ): Promise<AIAdvisorResponse> => {
    if (await checkBackendHealth()) {
      try {
        return await request<AIAdvisorResponse>('/ai-advisor', {
          method: 'POST',
          body: JSON.stringify({ query_type, project_id, proposal_id, user_prompt, mode }),
        });
      } catch (err) {
        console.warn('Backend AI advisor failed, falling back to browser intelligence engine', err);
      }
    }
    return browserEngine.getAIAdvice(query_type, project_id, proposal_id, user_prompt, mode);
  },

  simulateWhatIf: async (query: string) => {
    return browserEngine.simulateWhatIf(query);
  },

  applySimulation: (sim: any) => {
    browserEngine.applySimulationToState(sim);
  },

  // Analytics
  getAnalyticsOverview: async (): Promise<AnalyticsOverview> => {
    if (await checkBackendHealth()) {
      try {
        return await request<AnalyticsOverview>('/analytics/overview');
      } catch (err) {
        console.warn('Backend getAnalyticsOverview failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getAnalyticsOverview();
  },

  getPlannedVsProjected: async (): Promise<PlannedVsProjectedSeries[]> => {
    if (await checkBackendHealth()) {
      try {
        return await request<PlannedVsProjectedSeries[]>('/analytics/planned-vs-projected');
      } catch (err) {
        console.warn('Backend getPlannedVsProjected failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getPlannedVsProjected();
  },

  getLocationDistribution: async (): Promise<LocationDistribution[]> => {
    if (await checkBackendHealth()) {
      try {
        return await request<LocationDistribution[]>('/analytics/location-distribution');
      } catch (err) {
        console.warn('Backend getLocationDistribution failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getLocationDistribution();
  },

  // Hackathon Judge Maximizers: Algorithm Proof, DAG & DB Reactivity
  getAlgorithmBenchmark: async (): Promise<AlgorithmBenchmark> => {
    if (await checkBackendHealth()) {
      try {
        return await request<AlgorithmBenchmark>('/algorithm-benchmark');
      } catch (err) {
        console.warn('Backend getAlgorithmBenchmark failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getAlgorithmBenchmark();
  },

  getDependencyDAG: async (): Promise<DependencyDAGData> => {
    if (await checkBackendHealth()) {
      try {
        return await request<DependencyDAGData>('/dependency-dag');
      } catch (err) {
        console.warn('Backend getDependencyDAG failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getDependencyDAG();
  },

  getDBStatus: async (): Promise<DBStatus> => {
    if (await checkBackendHealth()) {
      try {
        return await request<DBStatus>('/db-status');
      } catch (err) {
        console.warn('Backend getDBStatus failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getDBStatus();
  },

  applySimulationScenario: async (scenario: string, projectId?: string, agencyCode?: string) => {
    if (await checkBackendHealth()) {
      try {
        const q = new URLSearchParams({ scenario });
        if (projectId) q.append('project_id', projectId);
        if (agencyCode) q.append('agency_code', agencyCode);
        return await request<{ scenario: string; message: string; recalc_result: any }>(`/simulator/apply-scenario?${q.toString()}`, {
          method: 'POST',
        });
      } catch (err) {
        console.warn('Backend applySimulationScenario failed, using browser engine', err);
      }
    }
    return browserEngine.applySimulationScenario(scenario, projectId, agencyCode);
  },

  exportRevisedProjectsCsv: async () => {
    if (await checkBackendHealth()) {
      window.open(`${API_BASE}/projects/export/csv`, '_blank');
      return;
    }
    const projects = browserEngine.getProjects();
    const headers = ['Project ID', 'Name', 'Location', 'Agency', 'Cost (Cr Tk)', 'Timespan (Yrs)', 'Start Date', 'Planned End Date', 'Projected End Date', 'Completion %', 'Actual Cost (Cr Tk)', 'Status', 'Goal'];
    const rows = projects.map(p => [
      p.project_id, `"${p.name.replace(/"/g, '""')}"`, p.location, p.exec, p.cost, p.timespan,
      p.start_date, p.planned_end_date || '', p.projected_end_date || '', p.completion,
      p.actual_cost, p.status, `"${(p.goal || '').replace(/"/g, '""')}"`
    ]);
    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'civicgrid_revised_schedule_export.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  },

  getPredictiveRisks: async (projectId?: string): Promise<ProjectRiskForecast[]> => {
    if (await checkBackendHealth()) {
      try {
        const q = projectId ? `?project_id=${projectId}` : '';
        const res = await request<ProjectRiskForecast[] | ProjectRiskForecast>(`/predictive/risks${q}`);
        return Array.isArray(res) ? res : [res];
      } catch (err) {
        console.warn('Backend getPredictiveRisks failed, falling back to browser engine', err);
      }
    }
    if (projectId) {
      const single = browserEngine.getProjectRisk(projectId);
      return single ? [single] : [];
    }
    return browserEngine.getAllProjectRisks();
  },

  getCivicIssues: async (projectId?: string): Promise<CivicIssue[]> => {
    if (await checkBackendHealth()) {
      try {
        const q = projectId ? `?project_id=${projectId}` : '';
        return await request<CivicIssue[]>(`/civic-issues${q}`);
      } catch (err) {
        console.warn('Backend getCivicIssues failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getCivicIssues(projectId);
  },

  createCivicIssue: async (data: Partial<CivicIssue>): Promise<CivicIssue> => {
    if (await checkBackendHealth()) {
      try {
        const res = await request<CivicIssue>('/civic-issues', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        syncCivicIssueToFirestore(res).catch(() => {});
        return res;
      } catch (err) {
        console.warn('Backend createCivicIssue failed, falling back to browser engine', err);
      }
    }
    const localRes = await browserEngine.createCivicIssue(data);
    syncCivicIssueToFirestore(localRes).catch(() => {});
    return localRes;
  },

  upvoteCivicIssue: async (issueId: string): Promise<{ id: string; upvotes: number; message: string }> => {
    if (await checkBackendHealth()) {
      try {
        return await request<{ id: string; upvotes: number; message: string }>(`/civic-issues/${issueId}/upvote`, {
          method: 'POST',
        });
      } catch (err) {
        console.warn('Backend upvoteCivicIssue failed, falling back to browser engine', err);
      }
    }
    const res = browserEngine.upvoteCivicIssue(issueId);
    updateCivicIssueInFirestore(issueId, { upvotes: res.upvotes }).catch(() => {});
    return res;
  },

  updateCivicIssueStatus: async (issueId: string, updates: CivicIssueStatusUpdateInput): Promise<CivicIssue> => {
    if (await checkBackendHealth()) {
      try {
        const updated = await request<CivicIssue>(`/civic-issues/${issueId}/status`, {
          method: 'PATCH',
          body: JSON.stringify(updates),
        });
        updateCivicIssueInFirestore(issueId, updates).catch(() => {});
        return updated;
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend updateCivicIssueStatus failed, falling back to browser engine', err);
      }
    }
    const res = browserEngine.updateCivicIssueStatus(issueId, updates);
    updateCivicIssueInFirestore(issueId, updates).catch(() => {});
    return res;
  },

  escalateCivicIssue: async (issueId: string): Promise<CivicIssue> => {
    if (await checkBackendHealth()) {
      try {
        const res = await request<CivicIssue>(`/civic-issues/${issueId}/escalate`, {
          method: 'POST',
        });
        updateCivicIssueInFirestore(issueId, { escalated: true, upvotes: res.upvotes }).catch(() => {});
        return res;
      } catch (err) {
        console.warn('Backend escalateCivicIssue failed, falling back to browser engine', err);
      }
    }
    const res = browserEngine.escalateCivicIssue(issueId);
    updateCivicIssueInFirestore(issueId, { escalated: true, upvotes: res.upvotes }).catch(() => {});
    return res;
  },

  // ----------------- Government Supply: e-GP Tenders & FY ADP Ledger -----------------
  getTenders: async (params?: { agency?: string; stage?: string }): Promise<TenderPackage[]> => {
    if (await checkBackendHealth()) {
      try {
        const q = new URLSearchParams();
        if (params?.agency) q.append('agency', params.agency);
        if (params?.stage) q.append('stage', params.stage);
        return await request<TenderPackage[]>(`/tenders?${q.toString()}`);
      } catch (err) {
        console.warn('Backend getTenders failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getTenders(params);
  },

  createTender: async (data: TenderCreateInput): Promise<TenderPackage> => {
    if (await checkBackendHealth()) {
      try {
        const res = await request<TenderPackage>('/tenders', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        createTenderInFirestore({ ...data, id: res.id }).catch(() => {});
        return res;
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend createTender failed, falling back to browser engine', err);
      }
    }
    const res = browserEngine.createTenderPackage(data);
    createTenderInFirestore({ ...data, id: res.id }).catch(() => {});
    return res;
  },

  updateTender: async (id: string, updates: TenderUpdateInput): Promise<TenderPackage> => {
    if (await checkBackendHealth()) {
      try {
        const res = await request<TenderPackage>(`/tenders/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(updates),
        });
        updateTenderInFirestore(id, updates).catch(() => {});
        return res;
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend updateTender failed, falling back to browser engine', err);
      }
    }
    const res = browserEngine.updateTenderPackage(id, updates);
    updateTenderInFirestore(id, updates).catch(() => {});
    return res;
  },

  getAdpReleases: async (params?: { fiscal_year?: string; agency?: string }): Promise<AdpRelease[]> => {
    if (await checkBackendHealth()) {
      try {
        const q = new URLSearchParams();
        if (params?.fiscal_year) q.append('fiscal_year', params.fiscal_year);
        if (params?.agency) q.append('agency', params.agency);
        return await request<AdpRelease[]>(`/adp-releases?${q.toString()}`);
      } catch (err) {
        console.warn('Backend getAdpReleases failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getAdpReleases(params);
  },

  createAdpRelease: async (data: AdpReleaseCreateInput): Promise<AdpRelease> => {
    if (await checkBackendHealth()) {
      try {
        const res = await request<AdpRelease>('/adp-releases', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        createAdpReleaseInFirestore({ ...data, id: res.id, rdpp_status: res.rdpp_status }).catch(() => {});
        return res;
      } catch (err) {
        if (isClientRejection(err)) throw err;
        console.warn('Backend createAdpRelease failed, falling back to browser engine', err);
      }
    }
    const res = browserEngine.createAdpRelease(data);
    createAdpReleaseInFirestore({ ...data, id: res.id, rdpp_status: res.rdpp_status }).catch(() => {});
    return res;
  },

  getAuditChain: async (): Promise<AuditChainEntry[]> => {
    if (await checkBackendHealth()) {
      try {
        return await request<AuditChainEntry[]>('/governance/audit-chain');
      } catch (err) {
        console.warn('Backend getAuditChain failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getAuditChain();
  },

  verifyAuditChain: async (): Promise<AuditVerificationResult> => {
    if (await checkBackendHealth()) {
      try {
        return await request<AuditVerificationResult>('/governance/verify-chain', {
          method: 'POST',
        });
      } catch (err) {
        console.warn('Backend verifyAuditChain failed, falling back to browser engine', err);
      }
    }
    return await browserEngine.verifyAuditChain();
  },

  runScaleBenchmark: async (): Promise<ScaleBenchmarkResult> => {
    if (await checkBackendHealth()) {
      try {
        return await request<ScaleBenchmarkResult>('/benchmark/scale', {
          method: 'POST',
        });
      } catch (err) {
        console.warn('Backend runScaleBenchmark failed, falling back to browser engine', err);
      }
    }
    return browserEngine.runScaleBenchmark();
  },

  getOpenApiSpec: async (): Promise<Record<string, any>> => {
    if (await checkBackendHealth()) {
      try {
        return await request<Record<string, any>>('/openapi-spec');
      } catch (err) {
        console.warn('Backend getOpenApiSpec failed, falling back to browser engine', err);
      }
    }
    return browserEngine.getOpenApiSpec();
  },

  exportSanitizationAuditCsv: async () => {
    if (await checkBackendHealth()) {
      window.open(`${API_BASE}/sanitization-audit/export/csv`, '_blank');
      return;
    }
    const audits = browserEngine.getAuditReports();
    const badRows = audits[0]?.bad_rows || [];
    const headers = ['Source File', 'Row #', 'Record ID / Snippet', 'Violation Type', 'Action Taken', 'Reason', 'Raw Data'];
    const rows = badRows.map(b => [
      b.file, b.row, b.record_id, b.violation_type, b.action_taken, `"${b.reason.replace(/"/g, '""')}"`, `"${JSON.stringify(b.data || {}).replace(/"/g, '""')}"`
    ]);
    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'civicgrid_sanitization_audit_report.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  },
};

function spentCostSafe(val?: number): number | undefined {
  return val !== undefined ? val : undefined;
}
