from datetime import date, datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field, field_validator

# ----------------- Auth Schemas -----------------
class LoginRequest(BaseModel):
    username: str
    password: Optional[str] = "civicgrid2026"
    role: Optional[str] = None  # Quick demo role: SYSADMIN, ECNEC, MOP, EXEC, APP
    agency: Optional[str] = None

class UserOut(BaseModel):
    user_id: Optional[str] = None
    username: str
    role: str
    committee: Optional[str] = None
    agency: Optional[str] = None

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut

class FirebaseTokenExchange(BaseModel):
    id_token: str
    display_name: Optional[str] = None
    requested_role: Optional[str] = None
    agency: Optional[str] = None

# ----------------- Agency Schemas -----------------
class AgencyBase(BaseModel):
    code: str
    name: str
    type: str
    description: Optional[str] = None

class AgencyOut(AgencyBase):
    active_projects_count: Optional[int] = 0
    active_components_count: Optional[int] = 0
    total_budget_allocated: Optional[float] = 0.0

    class Config:
        from_attributes = True

# ----------------- Constraint Schemas -----------------
class ConstraintBase(BaseModel):
    code: str
    max_limit: float
    constraint_type: str
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    description: Optional[str] = None

class ConstraintCreate(ConstraintBase):
    pass

class ConstraintOut(ConstraintBase):
    id: int

    class Config:
        from_attributes = True

# ----------------- Component Schemas -----------------
class ComponentBase(BaseModel):
    component_id: str
    ececuting_agency: str
    component_type: str
    depends_on: Optional[str] = None
    budget_ratio: float = 0.5

class ComponentCreate(ComponentBase):
    project_id: Optional[str] = None
    proposal_id: Optional[str] = None

class ComponentProgressUpdate(BaseModel):
    component_id: str
    completion_pct: float = Field(..., ge=0.0, le=100.0)
    spent_cost: Optional[float] = None

class ComponentOut(ComponentBase):
    project_id: Optional[str] = None
    proposal_id: Optional[str] = None
    allocated_cost: Optional[float] = None
    completion_pct: float = 0.0
    spent_cost: float = 0.0
    planned_start_date: Optional[date] = None
    planned_end_date: Optional[date] = None
    projected_start_date: Optional[date] = None
    projected_end_date: Optional[date] = None
    remaining_duration_years: Optional[float] = None
    status: str = "Pending"

    class Config:
        from_attributes = True

# ----------------- Project Schemas -----------------
class ProjectBase(BaseModel):
    name: str
    location: str
    latitude: float
    longitude: float
    exec: str
    cost: float
    timespan: int
    goal: Optional[str] = None
    start_date: date

class ProjectCreate(ProjectBase):
    project_id: str

class ProjectProgressUpdate(BaseModel):
    completion: float = Field(..., ge=0.0, le=100.0)
    actual_cost: Optional[float] = None
    component_updates: Optional[List[ComponentProgressUpdate]] = None

class CitizenFeedbackBase(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: str
    citizen_name: Optional[str] = "Anonymous Citizen"

class CitizenFeedbackCreate(CitizenFeedbackBase):
    pass

class CitizenFeedbackOut(CitizenFeedbackBase):
    id: int
    project_id: str
    created_at: datetime

    class Config:
        from_attributes = True

class ProjectOut(ProjectBase):
    project_id: str
    completion: float
    actual_cost: float
    planned_end_date: Optional[date] = None
    projected_end_date: Optional[date] = None
    status: str
    average_rating: Optional[float] = None
    feedback_count: Optional[int] = 0

    class Config:
        from_attributes = True

class ProjectDetailOut(ProjectOut):
    components: List[ComponentOut] = []
    feedbacks: List[CitizenFeedbackOut] = []

    class Config:
        from_attributes = True

# ----------------- Proposal Schemas -----------------
class ProposalComponentInput(BaseModel):
    component_type: str = "works"
    budget_ratio: float = 0.5
    depends_on: Optional[str] = None

class ProposalCreate(BaseModel):
    name: str
    location: str
    latitude: float
    longitude: float
    exec: str
    cost: float = Field(..., gt=0.0)
    timespan: int = Field(..., ge=1, le=15)
    goal: Optional[str] = None
    proposal_date: Optional[date] = None
    components: Optional[List[ProposalComponentInput]] = None

class ProposalUpdate(BaseModel):
    name: Optional[str] = None
    location: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    exec: Optional[str] = None
    cost: Optional[float] = Field(None, gt=0.0)
    timespan: Optional[int] = Field(None, ge=1, le=15)
    goal: Optional[str] = None
    status: Optional[str] = None
    review_notes: Optional[str] = None

class ProposalStatusUpdate(BaseModel):
    status: str
    review_notes: Optional[str] = None

class ProposalComplianceUpdate(BaseModel):
    eia_clearance: Optional[str] = None
    land_acquisition_status: Optional[str] = None
    finance_concurrence: Optional[bool] = None
    eirr_pct: Optional[float] = Field(None, ge=0.0, le=100.0)
    bcr_ratio: Optional[float] = Field(None, ge=0.1, le=20.0)

class ProposalRatingCreate(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = None

class ProposalRatingOut(BaseModel):
    proposal_id: str
    user_id: str
    username: str
    rating: int
    comment: Optional[str] = None
    average_rating: Optional[float] = None
    rating_count: int = 0
    user_rating: Optional[int] = None
    created_at: datetime

class ProposalApproveRequest(BaseModel):
    approved_start_date: Optional[date] = None
    review_notes: Optional[str] = "Approved by authority"

class ProposalRejectRequest(BaseModel):
    rejection_reason: str = "Proposal rejected due to budget or schedule conflicts"

class TimeframeSuggestionOut(BaseModel):
    optimal_start_date: date
    optimal_end_date: date
    timespan_years: int
    bottleneck_constraint: Optional[str] = None
    constraint_details: Dict[str, Any] = {}
    is_immediate: bool = False
    earliest_available_slot_reason: str

class ProposalOut(BaseModel):
    proposal_id: str
    name: str
    location: str
    latitude: float
    longitude: float
    exec: str
    cost: float
    timespan: int
    goal: Optional[str] = None
    proposal_date: date
    status: str
    approving_authority: str
    suggested_start_date: Optional[date] = None
    suggested_end_date: Optional[date] = None
    review_notes: Optional[str] = None
    components: List[ComponentOut] = []
    average_rating: Optional[float] = None
    rating_count: int = 0
    user_rating: Optional[int] = None
    eia_clearance: str = "Pending"
    land_acquisition_status: str = "Cleared"
    finance_concurrence: bool = False
    eirr_pct: float = 14.8
    bcr_ratio: float = 1.32

    class Config:
        from_attributes = True

# ----------------- Ingestion & Audit Schemas -----------------
class IngestionAuditOut(BaseModel):
    id: int
    timestamp: datetime
    total_files: int
    total_rows_read: int
    total_rows_loaded: int
    total_bad_rows: int
    summary: Dict[str, Any] = {}
    bad_rows: List[Dict[str, Any]] = []

    class Config:
        from_attributes = True

# ----------------- AI Advisor Schemas -----------------
class AIStatusResponse(BaseModel):
    connected: bool
    provider: str = "server_env"
    model: str = "gemini-2.5-flash"
    latency_ms: float = 0.0
    projects_indexed: int = 0

class AIAdvisorRequest(BaseModel):
    query_type: str = "bottleneck"  # 'bottleneck', 'feedback_summary', 'dpp_recommendation', 'general'
    project_id: Optional[str] = None
    proposal_id: Optional[str] = None
    user_prompt: Optional[str] = None
    mode: str = "instant"  # 'instant' or 'deep'

class AIChatRequest(BaseModel):
    prompt: str
    mode: str = "instant"  # 'instant' or 'deep'
    project_id: Optional[str] = None
    proposal_id: Optional[str] = None

class AIAdvisorResponse(BaseModel):
    analysis: str
    bottlenecks: List[str] = []
    recommendations: List[str] = []
    metrics: Dict[str, Any] = {}
    source: str = "gemini-2.5-flash"  # or 'rule-based-fallback'
    reasoning_trace: Optional[Dict[str, Any]] = None
    artifacts: Optional[Dict[str, Any]] = None

# ----------------- Civic Issue Schemas -----------------
class CivicIssueCreate(BaseModel):
    project_id: str
    category: str
    description: str
    citizen_name: Optional[str] = "Anonymous Citizen"
    citizen_phone: Optional[str] = None
    location_name: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    photo_url: Optional[str] = None

class CivicIssueOut(BaseModel):
    id: str
    project_id: str
    project_name: Optional[str] = None
    category: str
    description: str
    citizen_name: str
    citizen_phone: Optional[str] = None
    location_name: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    photo_url: Optional[str] = None
    upvotes: int = 1
    status: str = "Open"
    assigned_agency: Optional[str] = None
    sla_hours: int = 72
    sla_due_at: Optional[datetime] = None
    escalated: bool = False
    resolution_notes: Optional[str] = None
    updated_by: Optional[str] = None
    updated_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        from_attributes = True

class CivicIssueStatusUpdate(BaseModel):
    status: str
    assigned_agency: Optional[str] = None
    resolution_notes: Optional[str] = None

# ----------------- Government Supply: e-GP Tenders & FY ADP Ledgers -----------------
class TenderPackageCreate(BaseModel):
    package_code: str
    egp_tender_id: str
    project_id: Optional[str] = None
    proposal_id: Optional[str] = None
    agency: str
    title: str
    procurement_method: str = "OTM"
    official_estimate_cr: float = Field(..., gt=0.0)
    contract_value_cr: Optional[float] = Field(None, ge=0.0)
    contractor_name: Optional[str] = None
    performance_security_pct: float = Field(10.0, ge=0.0, le=30.0)
    stage: str = "NIT Published"
    milestone_pct: float = Field(0.0, ge=0.0, le=100.0)
    ipc_billed_cr: float = Field(0.0, ge=0.0)
    awarded_date: Optional[date] = None

class TenderPackageUpdate(BaseModel):
    stage: Optional[str] = None
    contractor_name: Optional[str] = None
    contract_value_cr: Optional[float] = Field(None, ge=0.0)
    milestone_pct: Optional[float] = Field(None, ge=0.0, le=100.0)
    ipc_billed_cr: Optional[float] = Field(None, ge=0.0)
    performance_security_pct: Optional[float] = Field(None, ge=0.0, le=30.0)

class TenderPackageOut(BaseModel):
    id: str
    package_code: str
    egp_tender_id: str
    project_id: Optional[str] = None
    project_name: Optional[str] = None
    proposal_id: Optional[str] = None
    agency: str
    title: str
    procurement_method: str
    official_estimate_cr: float
    contract_value_cr: Optional[float] = None
    contractor_name: Optional[str] = None
    performance_security_pct: float = 10.0
    stage: str
    milestone_pct: float = 0.0
    ipc_billed_cr: float = 0.0
    awarded_date: Optional[date] = None
    updated_at: Optional[datetime] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class AdpReleaseCreate(BaseModel):
    fiscal_year: str
    project_id: str
    agency: str
    adp_allocation_cr: float = Field(..., gt=0.0)
    fund_released_cr: float = Field(..., ge=0.0)
    actual_disbursed_cr: float = Field(0.0, ge=0.0)
    go_reference: Optional[str] = None
    tranche_label: str = "Q1-Q2 Release"
    remarks: Optional[str] = None
    release_date: Optional[date] = None

class AdpReleaseOut(BaseModel):
    id: str
    fiscal_year: str
    project_id: str
    project_name: Optional[str] = None
    project_cost_cr: Optional[float] = None
    project_actual_cost_cr: Optional[float] = None
    cost_escalation_pct: float = 0.0
    agency: str
    adp_allocation_cr: float
    fund_released_cr: float
    actual_disbursed_cr: float
    go_reference: Optional[str] = None
    tranche_label: str
    rdpp_status: str
    remarks: Optional[str] = None
    release_date: date
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True

# ----------------- Governance Audit & Scale Schemas -----------------
class AuditLogOut(BaseModel):
    id: int
    timestamp: datetime
    action: str
    actor: str
    details: str
    prev_hash: str
    hash: str

    class Config:
        from_attributes = True

class ScaleBenchmarkOut(BaseModel):
    total_projects: int
    total_components: int
    total_constraints: int
    execution_time_ms: float
    throughput_items_per_sec: float
    dag_acyclic: bool
    precedence_satisfaction_pct: float
    resource_conflicts_resolved: int
    status: str
    timestamp: str

