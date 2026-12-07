from datetime import datetime, date
from typing import Optional, List
from sqlalchemy import (
    Column, String, Integer, Float, Date, DateTime, ForeignKey, Text, Boolean, UniqueConstraint
)
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()

class Agency(Base):
    __tablename__ = "agencies"

    code = Column(String(50), primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    type = Column(String(50), nullable=False)  # 'EXEC' or 'APPROV'
    description = Column(Text, nullable=True)

    projects = relationship("Project", back_populates="agency")
    proposals = relationship("Proposal", back_populates="agency")
    components = relationship("Component", back_populates="agency")


class UserType(Base):
    __tablename__ = "user_types"

    code = Column(String(50), primary_key=True, index=True)
    committee = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)


class Constraint(Base):
    __tablename__ = "constraints"

    id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(100), nullable=False, index=True)  # agency code, location name, etc.
    max_limit = Column(Float, nullable=False)
    constraint_type = Column(String(100), nullable=False, index=True)
    # constraint_type: 'executing_agency_limit', 'location_limit', 'yearly_funding', 'blackout_period'
    start_date = Column(Date, nullable=True)  # for blackout constraints
    end_date = Column(Date, nullable=True)    # for blackout constraints
    description = Column(Text, nullable=True)


class Project(Base):
    __tablename__ = "projects"

    project_id = Column(String(50), primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    location = Column(String(100), nullable=False, index=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    exec = Column(String(50), ForeignKey("agencies.code"), nullable=False, index=True)
    cost = Column(Float, nullable=False)  # in Crore Tk
    timespan = Column(Integer, nullable=False)  # in Years
    goal = Column(Text, nullable=True)
    start_date = Column(Date, nullable=False)
    completion = Column(Float, default=0.0)  # Completion %
    actual_cost = Column(Float, default=0.0)  # in Crore Tk

    # Calculated / dynamic runtime scheduling fields
    planned_end_date = Column(Date, nullable=True)
    projected_end_date = Column(Date, nullable=True)
    status = Column(String(50), default="Running", index=True)  # 'Running', 'Delayed', 'Completed', 'Approved', 'Proposed', 'Canceled'
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    agency = relationship("Agency", back_populates="projects")
    components = relationship("Component", back_populates="project", cascade="all, delete-orphan")
    feedbacks = relationship("CitizenFeedback", back_populates="project", cascade="all, delete-orphan")
    civic_issues = relationship("CivicIssue", back_populates="project", cascade="all, delete-orphan")


class Proposal(Base):
    __tablename__ = "proposals"

    proposal_id = Column(String(50), primary_key=True, index=True)  # e.g. 'prop3072'
    name = Column(String(255), nullable=False)
    location = Column(String(100), nullable=False, index=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    exec = Column(String(50), ForeignKey("agencies.code"), nullable=False, index=True)
    cost = Column(Float, nullable=False)  # in Crore Tk
    timespan = Column(Integer, nullable=False)  # in Years
    goal = Column(Text, nullable=True)
    proposal_date = Column(Date, nullable=False)

    # Workflow & Approval fields
    status = Column(String(50), default="Pending", index=True)  # 'Pending', 'Under Review', 'Revision Requested', 'Approved', 'Rejected', 'Withdrawn'
    approving_authority = Column(String(50), nullable=False)  # 'MOP' (cost <= 50) or 'ECNEC' (cost > 50)
    suggested_start_date = Column(Date, nullable=True)
    suggested_end_date = Column(Date, nullable=True)
    review_notes = Column(Text, nullable=True)
    approved_at = Column(DateTime, nullable=True)
    average_rating = Column(Float, nullable=True)
    rating_count = Column(Integer, default=0)

    # Pre-Approval Compliance & Economic Feasibility (Bangladesh DPP Readiness)
    eia_clearance = Column(String(40), default="Pending")  # 'Cleared', 'In Review', 'Pending', 'Exempt'
    land_acquisition_status = Column(String(40), default="Cleared")  # 'Cleared', 'DC NOC Pending', 'Not Required'
    finance_concurrence = Column(Boolean, default=False)
    eirr_pct = Column(Float, default=14.8)
    bcr_ratio = Column(Float, default=1.32)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    agency = relationship("Agency", back_populates="proposals")
    components = relationship("Component", back_populates="proposal", cascade="all, delete-orphan")
    ratings = relationship("ProposalRating", back_populates="proposal", cascade="all, delete-orphan")


class ProposalRating(Base):
    __tablename__ = "proposal_ratings"

    id = Column(Integer, primary_key=True, autoincrement=True)
    proposal_id = Column(String(50), ForeignKey("proposals.proposal_id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(100), nullable=False, index=True)
    username = Column(String(100), nullable=False)
    rating = Column(Integer, nullable=False)  # 1 to 5
    comment = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    proposal = relationship("Proposal", back_populates="ratings")

    __table_args__ = (
        UniqueConstraint("proposal_id", "user_id", name="uq_proposal_user_rating"),
    )


class Component(Base):
    __tablename__ = "components"

    component_id = Column(String(50), primary_key=True, index=True)  # e.g. 'comp1459'
    project_id = Column(String(50), ForeignKey("projects.project_id", ondelete="CASCADE"), nullable=True, index=True)
    proposal_id = Column(String(50), ForeignKey("proposals.proposal_id", ondelete="CASCADE"), nullable=True, index=True)
    ececuting_agency = Column(String(50), ForeignKey("agencies.code"), nullable=False, index=True)
    component_type = Column(String(50), nullable=False)  # 'goods', 'works', 'services'
    depends_on = Column(String(50), nullable=True, index=True)  # parent component_id
    budget_ratio = Column(Float, nullable=False, default=0.5)

    # Dynamic execution tracking
    allocated_cost = Column(Float, nullable=True)
    completion_pct = Column(Float, default=0.0)
    spent_cost = Column(Float, default=0.0)
    planned_start_date = Column(Date, nullable=True)
    planned_end_date = Column(Date, nullable=True)
    projected_start_date = Column(Date, nullable=True)
    projected_end_date = Column(Date, nullable=True)
    remaining_duration_years = Column(Float, nullable=True)
    status = Column(String(50), default="Pending", index=True)

    agency = relationship("Agency", back_populates="components")
    project = relationship("Project", back_populates="components")
    proposal = relationship("Proposal", back_populates="components")


class CitizenFeedback(Base):
    __tablename__ = "citizen_feedbacks"

    id = Column(Integer, primary_key=True, autoincrement=True)
    project_id = Column(String(50), ForeignKey("projects.project_id", ondelete="CASCADE"), nullable=False, index=True)
    citizen_name = Column(String(100), default="Anonymous Citizen")
    rating = Column(Integer, nullable=False)  # 1 to 5
    comment = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    project = relationship("Project", back_populates="feedbacks")


class IngestionAudit(Base):
    __tablename__ = "ingestion_audits"

    id = Column(Integer, primary_key=True, autoincrement=True)
    timestamp = Column(DateTime, default=datetime.utcnow)
    total_files = Column(Integer, default=0)
    total_rows_read = Column(Integer, default=0)
    total_rows_loaded = Column(Integer, default=0)
    total_bad_rows = Column(Integer, default=0)
    summary_json = Column(Text, nullable=True)  # JSON breakdown
    bad_rows_log = Column(Text, nullable=True)  # Detailed log with file, row #, reason


class CivicIssue(Base):
    __tablename__ = "civic_issues"

    id = Column(String(50), primary_key=True, index=True)
    project_id = Column(String(50), ForeignKey("projects.project_id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(100), nullable=False)  # 'Traffic Bottleneck', 'Road Damage', 'Waterlogging', 'Work Stalled', 'Safety Hazard'
    description = Column(Text, nullable=False)
    citizen_name = Column(String(100), default="Anonymous Citizen")
    citizen_phone = Column(String(50), nullable=True)
    location_name = Column(String(100), nullable=False)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    photo_url = Column(Text, nullable=True)  # Base64 data URL
    upvotes = Column(Integer, default=1)
    status = Column(String(50), default="Open", index=True)  # 'Open', 'Assigned', 'Under Investigation', 'Remediated', 'Closed'
    assigned_agency = Column(String(50), nullable=True, index=True)
    sla_hours = Column(Integer, default=72)
    sla_due_at = Column(DateTime, nullable=True)
    escalated = Column(Boolean, default=False)
    resolution_notes = Column(Text, nullable=True)
    updated_by = Column(String(100), nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)

    project = relationship("Project", back_populates="civic_issues")


class ProcurementPackage(Base):
    """e-GP Tender & Contractor Milestone Procurement Tracking."""
    __tablename__ = "tenders"

    id = Column(String(50), primary_key=True, index=True)
    package_code = Column(String(60), nullable=False, index=True)
    egp_tender_id = Column(String(50), nullable=False, index=True)
    project_id = Column(String(50), ForeignKey("projects.project_id", ondelete="SET NULL"), nullable=True, index=True)
    proposal_id = Column(String(50), ForeignKey("proposals.proposal_id", ondelete="SET NULL"), nullable=True, index=True)
    agency = Column(String(50), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    procurement_method = Column(String(30), default="OTM")  # OTM, LTM, RFP, DPM
    official_estimate_cr = Column(Float, nullable=False)
    contract_value_cr = Column(Float, nullable=True)
    contractor_name = Column(String(200), nullable=True)
    performance_security_pct = Column(Float, default=10.0)
    stage = Column(String(50), default="NIT Published", index=True)
    milestone_pct = Column(Float, default=0.0)
    ipc_billed_cr = Column(Float, default=0.0)
    awarded_date = Column(Date, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class AdpRelease(Base):
    """Fiscal Year ADP Allocation, Ministry Fund Release & RDPP Revision Ledger."""
    __tablename__ = "adp_releases"

    id = Column(String(50), primary_key=True, index=True)
    fiscal_year = Column(String(20), nullable=False, index=True)
    project_id = Column(String(50), ForeignKey("projects.project_id", ondelete="CASCADE"), nullable=False, index=True)
    agency = Column(String(50), nullable=False, index=True)
    adp_allocation_cr = Column(Float, nullable=False)
    fund_released_cr = Column(Float, nullable=False)
    actual_disbursed_cr = Column(Float, default=0.0)
    go_reference = Column(String(100), nullable=True)
    tranche_label = Column(String(60), default="Q1-Q2 Release")
    rdpp_status = Column(String(50), default="Within DPP Limit")
    remarks = Column(Text, nullable=True)
    release_date = Column(Date, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    timestamp = Column(DateTime, default=datetime.utcnow)
    action = Column(String(100), nullable=False)
    actor = Column(String(100), nullable=False)
    details = Column(Text, nullable=False)
    prev_hash = Column(String(64), nullable=False)
    hash = Column(String(64), nullable=False)