import os
import sys
import pytest
from datetime import date
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from models import Base, Agency, Proposal, ProposalRating
from main import app, get_db


@pytest.fixture
def api_client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    # Seed initial agencies & a test proposal
    db = TestingSession()
    db.add_all([
        Agency(code="LGD", name="Local Government Division", type="EXEC", description="Municipal"),
        Agency(code="MOEDU", name="Ministry of Education", type="EXEC", description="Schools"),
        Agency(code="MOP", name="Ministry of Planning", type="APPROV", description="<= 50 Cr"),
        Agency(code="ECNEC", name="ECNEC", type="APPROV", description="> 50 Cr"),
    ])
    db.add(
        Proposal(
            proposal_id="prop_seed_01",
            name="Daudpur Water Supply & Canal Rehabilitation",
            location="Daudpur",
            latitude=23.62,
            longitude=90.50,
            exec="LGD",
            cost=24.0,
            timespan=2,
            goal="Improve safe drinking water access",
            proposal_date=date(2026, 1, 15),
            status="Pending",
            approving_authority="MOP",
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
        yield client, TestingSession
    app.dependency_overrides.clear()


def _get_token(client: TestClient, role_type: str) -> str:
    res = client.post(f"/api/auth/quick-login?role_type={role_type}")
    assert res.status_code == 200
    return res.json()["access_token"]


def test_rbac_admin_and_lgd_proposal_lifecycle(api_client):
    client, _ = api_client
    lgd_token = _get_token(client, "EXEC_LGD")
    admin_token = _get_token(client, "SYSADMIN")
    mop_token = _get_token(client, "MOP")

    # 1. LGD can create a proposal
    create_res = client.post(
        "/api/proposals",
        headers={"Authorization": f"Bearer {lgd_token}"},
        json={
            "name": "Kanchan Drainage Pipeline",
            "location": "Kanchan",
            "latitude": 23.82,
            "longitude": 90.54,
            "exec": "LGD",
            "cost": 18.5,
            "timespan": 2,
            "goal": "Prevent monsoon flooding",
        },
    )
    assert create_res.status_code == 200
    created_id = create_res.json()["proposal_id"]
    assert create_res.json()["approving_authority"] == "MOP"

    # 2. LGD can edit & update the proposal (cost raised > 50 switches authority to ECNEC)
    edit_res = client.put(
        f"/api/proposals/{created_id}",
        headers={"Authorization": f"Bearer {lgd_token}"},
        json={
            "name": "Kanchan Drainage Pipeline Phase II",
            "cost": 65.0,
            "goal": "Expanded flood mitigation",
        },
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["name"] == "Kanchan Drainage Pipeline Phase II"
    assert edit_res.json()["approving_authority"] == "ECNEC"

    # 3. LGD can manage workflow status (Pending -> Under Review), but cannot self-Approve
    status_res = client.patch(
        f"/api/proposals/{created_id}/status",
        headers={"Authorization": f"Bearer {lgd_token}"},
        json={"status": "Under Review", "review_notes": "Submitted for PEC review"},
    )
    assert status_res.status_code == 200
    assert status_res.json()["status"] == "Under Review"

    self_approve = client.patch(
        f"/api/proposals/{created_id}/status",
        headers={"Authorization": f"Bearer {lgd_token}"},
        json={"status": "Approved"},
    )
    assert self_approve.status_code == 403

    # 4. Admin can edit, change status, and delete proposals
    admin_edit = client.put(
        f"/api/proposals/{created_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"cost": 30.0},
    )
    assert admin_edit.status_code == 200
    assert admin_edit.json()["approving_authority"] == "MOP"

    # MOP approves <= 50 Cr proposal cleanly
    approve_res = client.post(
        f"/api/proposals/{created_id}/approve",
        headers={"Authorization": f"Bearer {mop_token}"},
        json={"review_notes": "Cleared by MOP"},
    )
    assert approve_res.status_code == 200

    # Admin can delete seed proposal cleanly
    del_res = client.delete(
        "/api/proposals/prop_seed_01",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert del_res.status_code == 200


def test_rbac_citizen_and_guest_strictly_blocked_from_writes(api_client):
    client, _ = api_client
    citizen_token = _get_token(client, "CITIZEN_A")

    # Unauthenticated guest attempts -> 401
    assert client.post("/api/proposals", json={
        "name": "Hack", "location": "Daudpur", "latitude": 23.6, "longitude": 90.5,
        "exec": "LGD", "cost": 10.0, "timespan": 1
    }).status_code == 401
    assert client.put("/api/proposals/prop_seed_01", json={"name": "Hacked"}).status_code == 401
    assert client.patch("/api/proposals/prop_seed_01/status", json={"status": "Approved"}).status_code == 401
    assert client.delete("/api/proposals/prop_seed_01").status_code == 401
    assert client.post("/api/proposals/prop_seed_01/approve", json={}).status_code == 401
    assert client.post("/api/proposals/prop_seed_01/reject", json={"rejection_reason": "x"}).status_code == 401

    # Citizen attempts -> strictly 403 Forbidden across all mutation endpoints
    headers = {"Authorization": f"Bearer {citizen_token}"}
    assert client.post("/api/proposals", headers=headers, json={
        "name": "Citizen Proposal", "location": "Daudpur", "latitude": 23.6, "longitude": 90.5,
        "exec": "LGD", "cost": 10.0, "timespan": 1
    }).status_code == 403
    assert client.put("/api/proposals/prop_seed_01", headers=headers, json={"name": "Edited by Citizen"}).status_code == 403
    assert client.patch("/api/proposals/prop_seed_01/status", headers=headers, json={"status": "Approved"}).status_code == 403
    assert client.delete("/api/proposals/prop_seed_01", headers=headers).status_code == 403
    assert client.post("/api/proposals/prop_seed_01/approve", headers=headers, json={}).status_code == 403
    assert client.post("/api/proposals/prop_seed_01/reject", headers=headers, json={"rejection_reason": "No"}).status_code == 403

    # Verify proposal remains untouched
    prop = client.get("/api/proposals/prop_seed_01", headers=headers).json()
    assert prop["name"] == "Daudpur Water Supply & Canal Rehabilitation"
    assert prop["status"] == "Pending"


def test_single_rating_per_user_per_proposal_and_atomic_aggregation(api_client):
    client, SessionLocal = api_client
    citizen_a = _get_token(client, "CITIZEN_A")
    citizen_b = _get_token(client, "CITIZEN_B")

    # 1. Unauthenticated guest cannot rate -> 401
    guest_rate = client.post("/api/proposals/prop_seed_01/ratings", json={"rating": 5})
    assert guest_rate.status_code == 401

    # 2. Citizen A rates proposal once -> 200 OK
    rate_a1 = client.post(
        "/api/proposals/prop_seed_01/ratings",
        headers={"Authorization": f"Bearer {citizen_a}"},
        json={"rating": 4},
    )
    assert rate_a1.status_code == 200
    body_a1 = rate_a1.json()
    assert body_a1["rating"] == 4
    assert body_a1["rating_count"] == 1
    assert body_a1["average_rating"] == 4.0
    assert body_a1["user_rating"] == 4

    # 3. Citizen A tries to submit a second rating -> 409 Conflict
    rate_a2 = client.post(
        "/api/proposals/prop_seed_01/ratings",
        headers={"Authorization": f"Bearer {citizen_a}"},
        json={"rating": 1},
    )
    assert rate_a2.status_code == 409

    # Fetch as Citizen A -> user_rating == 4, count stays 1
    view_a = client.get("/api/proposals/prop_seed_01", headers={"Authorization": f"Bearer {citizen_a}"}).json()
    assert view_a["rating_count"] == 1
    assert view_a["average_rating"] == 4.0
    assert view_a["user_rating"] == 4

    # 4. Citizen B logs in -> sees unrated state (user_rating is None)
    view_b_before = client.get("/api/proposals/prop_seed_01", headers={"Authorization": f"Bearer {citizen_b}"}).json()
    assert view_b_before["rating_count"] == 1
    assert view_b_before["average_rating"] == 4.0
    assert view_b_before["user_rating"] is None

    # 5. Citizen B rates 5 stars -> average atomically becomes 4.5, count becomes 2
    rate_b1 = client.post(
        "/api/proposals/prop_seed_01/ratings",
        headers={"Authorization": f"Bearer {citizen_b}"},
        json={"rating": 5},
    )
    assert rate_b1.status_code == 200
    assert rate_b1.json()["rating_count"] == 2
    assert rate_b1.json()["average_rating"] == 4.5
    assert rate_b1.json()["user_rating"] == 5

    # Citizen B cannot rate twice -> 409 Conflict
    assert client.post(
        "/api/proposals/prop_seed_01/ratings",
        headers={"Authorization": f"Bearer {citizen_b}"},
        json={"rating": 2},
    ).status_code == 409

    # 6. Verify DB UniqueConstraint directly prevents duplicate (proposal_id, user_id)
    db = SessionLocal()
    try:
        db.add(ProposalRating(proposal_id="prop_seed_01", user_id="citizen", username="citizen", rating=3))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
    finally:
        db.close()
