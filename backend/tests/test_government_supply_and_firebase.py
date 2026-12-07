import os
import sys
from datetime import date, datetime
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import main as backend_main
from models import Base, Agency, Project, Proposal, CivicIssue
from main import app, get_db


@pytest.fixture
def supply_client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    db = TestingSession()
    db.add_all([
        Agency(code="LGD", name="Local Government Division", type="EXEC", description="Municipal"),
        Agency(code="MOP", name="Ministry of Planning", type="APPROV", description="<= 50 Cr"),
        Agency(code="ECNEC", name="ECNEC", type="APPROV", description="> 50 Cr"),
    ])
    db.add(
        Project(
            project_id="proj_adp_01",
            name="Mirpur Drainage Improvement Phase-2",
            location="Mirpur",
            latitude=23.81,
            longitude=90.36,
            exec="LGD",
            cost=100.0,
            timespan=3,
            goal="Prevent urban flooding",
            start_date=date(2025, 1, 1),
            planned_end_date=date(2027, 12, 31),
            projected_end_date=date(2028, 3, 15),
            completion=40.0,
            actual_cost=122.0,  # > 15% escalation -> triggers RDPP Review Required
            status="Running",
        )
    )
    db.add(
        Proposal(
            proposal_id="prop_comp_01",
            name="Uttara Radial Corridor Upgrade",
            location="Uttara",
            latitude=23.87,
            longitude=90.38,
            exec="LGD",
            cost=64.0,
            timespan=2,
            goal="Reduce radial gridlock",
            proposal_date=date(2026, 2, 1),
            status="Pending",
            approving_authority="ECNEC",
        )
    )
    db.add(
        CivicIssue(
            id="issue_test_01",
            project_id="proj_adp_01",
            category="Safety Hazard",
            description="Open stormwater excavation without safety barrier",
            citizen_name="Tariqul Islam",
            location_name="Mirpur-10",
            upvotes=2,
            status="Open",
            assigned_agency="LGD",
            sla_hours=48,
            sla_due_at=datetime.utcnow(),
            escalated=False,
        )
    )
    db.commit()
    db.close()

    def override_get_db():
        session = TestingSession()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()


def _login_headers(client: TestClient, role_type: str) -> dict:
    res = client.post(f"/api/auth/quick-login?role_type={role_type}")
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_firebase_token_exchange_verification_and_fail_closed_roles(supply_client, monkeypatch):
    # 1. Default email sign-in must fail-closed to Citizen ('APP')
    monkeypatch.setenv("FIREBASE_ADMIN_EMAILS", "superadmin@civicgrid.gov.bd")
    monkeypatch.setattr(
        backend_main.google_id_token,
        "verify_firebase_token",
        lambda token, req, audience=None: {
            "user_id": "fb_uid_citizen_1",
            "email": "citizen.one@example.com",
            "name": "Citizen One",
        },
    )
    res_cit = supply_client.post(
        "/api/auth/firebase",
        json={"id_token": "fake-valid-token", "requested_role": "SYSADMIN"},
    )
    assert res_cit.status_code == 200, res_cit.text
    assert res_cit.json()["user"]["role"] == "APP"  # Never honor client-supplied requested_role

    # 2. Admin allowlist email receives SYSADMIN
    monkeypatch.setattr(
        backend_main.google_id_token,
        "verify_firebase_token",
        lambda token, req, audience=None: {
            "sub": "fb_uid_admin_1",
            "email": "superadmin@civicgrid.gov.bd",
            "name": "Super Admin",
        },
    )
    res_adm = supply_client.post("/api/auth/firebase", json={"id_token": "fake-admin-token"})
    assert res_adm.status_code == 200
    assert res_adm.json()["user"]["role"] == "SYSADMIN"

    # 3. Custom claim role honored from verified token
    monkeypatch.setattr(
        backend_main.google_id_token,
        "verify_firebase_token",
        lambda token, req, audience=None: {
            "user_id": "fb_uid_lgd",
            "email": "lgd@gov.bd",
            "role": "EXEC",
            "agency": "LGD",
        },
    )
    res_exec = supply_client.post("/api/auth/firebase", json={"id_token": "fake-exec-token"})
    assert res_exec.status_code == 200
    assert res_exec.json()["user"]["role"] == "EXEC"
    assert res_exec.json()["user"]["agency"] == "LGD"

    # 4. Invalid token rejected 401
    def _raise(*args, **kwargs):
        raise ValueError("Bad signature")

    monkeypatch.setattr(backend_main.google_id_token, "verify_firebase_token", _raise)
    res_bad = supply_client.post("/api/auth/firebase", json={"id_token": "corrupted"})
    assert res_bad.status_code == 401


def test_proposal_compliance_rbac_and_persistence(supply_client):
    admin_hdr = _login_headers(supply_client, "SYSADMIN")
    cit_hdr = _login_headers(supply_client, "CITIZEN_A")

    # Citizen & Guest blocked from updating compliance
    r_guest = supply_client.patch(
        "/api/proposals/prop_comp_01/compliance",
        json={"eia_clearance": "Cleared"},
    )
    assert r_guest.status_code in (401, 403)

    r_cit = supply_client.patch(
        "/api/proposals/prop_comp_01/compliance",
        json={"finance_concurrence": True},
        headers=cit_hdr,
    )
    assert r_cit.status_code == 403

    # Admin updates compliance cleanly
    r_ok = supply_client.patch(
        "/api/proposals/prop_comp_01/compliance",
        json={
            "eia_clearance": "Cleared",
            "land_acquisition_status": "Cleared",
            "finance_concurrence": True,
            "eirr_pct": 18.4,
            "bcr_ratio": 1.65,
        },
        headers=admin_hdr,
    )
    assert r_ok.status_code == 200, r_ok.text
    body = r_ok.json()
    assert body["eia_clearance"] == "Cleared"
    assert body["finance_concurrence"] is True
    assert body["eirr_pct"] == 18.4
    assert body["bcr_ratio"] == 1.65


def test_tenders_and_adp_releases_supply_endpoints_and_rbac(supply_client):
    lgd_hdr = _login_headers(supply_client, "EXEC_LGD")
    mop_hdr = _login_headers(supply_client, "MOP")
    cit_hdr = _login_headers(supply_client, "CITIZEN_A")

    # Citizen cannot create tender or ADP release
    assert supply_client.post(
        "/api/tenders",
        json={
            "package_code": "LGD/OTM/99",
            "egp_tender_id": "eGP-999999",
            "agency": "LGD",
            "title": "Blocked Tender",
            "official_estimate_cr": 12.0,
        },
        headers=cit_hdr,
    ).status_code == 403

    assert supply_client.post(
        "/api/adp-releases",
        json={
            "fiscal_year": "FY 2025-26",
            "project_id": "proj_adp_01",
            "agency": "LGD",
            "adp_allocation_cr": 30.0,
            "fund_released_cr": 20.0,
        },
        headers=cit_hdr,
    ).status_code == 403

    # LGD creates & updates e-GP Tender package
    t_res = supply_client.post(
        "/api/tenders",
        json={
            "package_code": "LGD/OTM/2026-01",
            "egp_tender_id": "eGP-774120",
            "project_id": "proj_adp_01",
            "agency": "LGD",
            "title": "Primary Box Culvert Civil Lot-1",
            "procurement_method": "OTM",
            "official_estimate_cr": 38.0,
            "stage": "NIT Published",
        },
        headers=lgd_hdr,
    )
    assert t_res.status_code == 200, t_res.text
    tid = t_res.json()["id"]

    t_upd = supply_client.patch(
        f"/api/tenders/{tid}",
        json={
            "stage": "Work Order Active",
            "contractor_name": "Padma Builders Ltd.",
            "contract_value_cr": 36.5,
            "milestone_pct": 45.0,
            "ipc_billed_cr": 16.4,
        },
        headers=lgd_hdr,
    )
    assert t_upd.status_code == 200, t_upd.text
    assert t_upd.json()["stage"] == "Work Order Active"
    assert t_upd.json()["milestone_pct"] == 45.0

    # MOP records ADP Release against escalated project (> 15% overrun -> RDPP alert)
    adp_res = supply_client.post(
        "/api/adp-releases",
        json={
            "fiscal_year": "FY 2025-26",
            "project_id": "proj_adp_01",
            "agency": "LGD",
            "adp_allocation_cr": 40.0,
            "fund_released_cr": 32.0,
            "actual_disbursed_cr": 28.5,
            "go_reference": "GO-2026-441",
            "tranche_label": "Q3 Tranche",
        },
        headers=mop_hdr,
    )
    assert adp_res.status_code == 200, adp_res.text
    adp_body = adp_res.json()
    assert adp_body["cost_escalation_pct"] == 22.0
    assert adp_body["rdpp_status"] == "RDPP Review Required"


def test_civic_issue_sla_dispatch_and_escalation(supply_client):
    lgd_hdr = _login_headers(supply_client, "EXEC_LGD")
    cit_hdr = _login_headers(supply_client, "CITIZEN_A")

    # Citizen blocked from updating official GRS ticket status
    assert supply_client.patch(
        "/api/civic-issues/issue_test_01/status",
        json={"status": "Closed"},
        headers=cit_hdr,
    ).status_code == 403

    # Officer moves ticket to Assigned / Under Investigation with notes
    upd = supply_client.patch(
        "/api/civic-issues/issue_test_01/status",
        json={
            "status": "Under Investigation",
            "assigned_agency": "LGD",
            "resolution_notes": "Site engineer dispatched with barricades.",
        },
        headers=lgd_hdr,
    )
    assert upd.status_code == 200, upd.text
    assert upd.json()["status"] == "Under Investigation"
    assert upd.json()["updated_by"] == "lgd_officer"

    # Citizen portal escalates overdue ticket
    esc = supply_client.post("/api/civic-issues/issue_test_01/escalate")
    assert esc.status_code == 200, esc.text
    assert esc.json()["escalated"] is True
    assert esc.json()["upvotes"] == 3
