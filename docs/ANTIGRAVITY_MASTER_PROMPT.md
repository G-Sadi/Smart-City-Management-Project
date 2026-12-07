# CivicGrid (`Smart-City-Management-Project`) — Antigravity IDE Master Architecture & Verification Prompt

Use this Master Prompt inside Google Antigravity IDE to maintain, extend, deploy, and audit **CivicGrid** end-to-end across **Firebase Authentication**, **Cloud Firestore**, **FastAPI + SQLAlchemy**, and **Bangladesh Government Project Supply (DPP, e-GP, ADP/RDPP, GRS)** workflows.

---

## Master Prompt

> **Role:** Principal GovTech Full-Stack Architect (React 19 + TypeScript + Vite + FastAPI + SQLAlchemy + Firebase Auth/Firestore).
> **Project:** CivicGrid (`f:\Smart City Management Project`) — Smart City Infrastructure OS for Bangladesh municipal & ministry planning (`ECNEC`, `MOP`, `LGD`, `MOEDU`, `PWD`, `LGED`, `BBA`).
>
> ### 1. Architectural Invariants (Non-Negotiable)
> 1. **Tri-Layer Execution Parity:** Every capability MUST work cleanly in all three runtime modes:
>    - **FastAPI + SQLite/PostgreSQL Live API** (`/api/*`, Bearer JWT + Google OAuth Firebase ID token bridge at `POST /api/auth/firebase`)
>    - **Firebase Auth + Cloud Firestore Live Mode** (`frontend/src/lib/firebase.ts`, `firebaseAuthService.ts`, `firestoreStore.ts`, enforced by `firestore.rules` and `firestore.indexes.json`)
>    - **Standalone Browser Engine / GitHub Pages SPA Fallback** (`frontend/src/browserEngine.ts` with `localStorage` persistence and zero failed-fetch crash loops; `ApiError` 4xx client rejections always surface directly to the user).
> 2. **Strict Role-Based Access Control (Fail-Closed):**
>    - New email/Google signups in Firebase & `/api/auth/firebase` MUST strictly default to **Citizen (`APP`)** unless explicitly verified by custom token claims, `FIREBASE_ADMIN_EMAILS`, or `SYSADMIN` assignment in Firestore `/users/{uid}`.
>    - **Admin Portal Blocking:** Citizen-role Firebase accounts MUST be rejected when attempting to log in via the Officer/Admin portal.
>    - **Proposal & Supply Mutation Lock:** Citizens have strictly read-only visibility across Proposals, Pre-Approval Clearances (EIA / Land NOC / Finance Concurrence), e-GP Tenders, and FY ADP Releases — UI controls remain hidden and both FastAPI (`401`/`403`) + Firestore Rules strictly reject unauthorized mutations.
> 3. **Tamper-Proof 1-Rating-Per-User-Per-Proposal:**
>    - Keyed deterministically in SQLite (`UniqueConstraint("proposal_id", "user_id")`), Firestore (`/proposal_ratings/{proposalId}_{uid}` inside `runTransaction`), and `browserEngine.ts` (`${proposalId}::${userId}`).
>    - Guests cannot vote (`401`); duplicate submissions by the same user return `409 Conflict`; aggregates (`average_rating`, `rating_count`) update atomically; switching Citizen A → Citizen B → Admin refreshes state immediately.
> 4. **Bangladesh Government Project Supply Lifecycle:**
>    - **DPP Pre-Approval Compliance Gate:** Track `eia_clearance`, `land_acquisition_status`, `finance_concurrence`, `eirr_pct`, and `bcr_ratio` (`PATCH /api/proposals/{id}/compliance`), with printable DPP Dossier view.
>    - **e-GP Procurement Tracker (`/api/tenders`):** Track package code, CPTU `egp_tender_id`, procurement method (`OTM`, `LTM`, `RFP`, `DPM`), tender stage transitions (`NIT Published` → `Completed`), milestone %, and IPC billing (Cr Tk).
>    - **FY ADP Fund Release & RDPP Escalation Ledger (`/api/adp-releases`):** Record Finance Division/Ministry GO releases and auto-flag **`RDPP Review Required`** whenever project cost escalation exceeds `15%` or status is `Delayed`.
>    - **Citizen GRS SLA & Dispatch (`PATCH /api/civic-issues/{id}/status`, `POST /api/civic-issues/{id}/escalate`):** Track category SLA windows (`48h` Safety Hazard, `72h` Waterlogging/Traffic, `120h` Work Stalled, `168h` Road Damage), agency dispatch notes, and Citizen SLA escalation.
>
> ### 2. Mandatory Firebase Security & Deployment Rules
> - NEVER commit real `.env`, `.env.local`, or `.firebaserc` credentials (only `.env.example` / `.firebaserc.example` templates).
> - Always author/audit Cloud Firestore rules via `firestore-rules-author` and validate before `firebase deploy --only firestore`.
> - Preserve Vite `base: '/Smart-City-Management-Project/'`, RCPSP scheduling determinism, SHA-256 immutable audit chain, Light/Dark theme, EN/BN language toggle, and Three.js 3D Digital Twin performance.
>
> ### 3. Mandatory Verification Gate Before Completion
> Run all checks cleanly from repository root:
> ```bash
> # Backend API, RBAC, Rating & Supply Tests
> cd backend && venv/Scripts/python.exe -m pytest tests/ -v
>
> # Frontend Typecheck, Lint, Build & Automated RBAC / UI Component Suites
> cd frontend
> npx tsc --noEmit
> npm run lint
> npm run build
> node tests/verify_proposal_rbac.mjs
> node tests/verify_ui_components_rbac.mjs
> ```
