import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  runTransaction,
  serverTimestamp,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { firebaseAuth, firestoreDb, isFirebaseConfigured } from './firebase';
import type {
  Proposal,
  ProposalUpdateInput,
  ProposalRatingResponse,
  ProposalComplianceUpdateInput,
  TenderPackage,
  TenderCreateInput,
  TenderUpdateInput,
  AdpRelease,
  AdpReleaseCreateInput,
  CivicIssue,
  CivicIssueStatusUpdateInput,
} from '../types';

export function isFirestoreActiveForWrite(): boolean {
  return Boolean(isFirebaseConfigured && firestoreDb && firebaseAuth?.currentUser);
}

export function isFirestoreReadable(): boolean {
  return Boolean(isFirebaseConfigured && firestoreDb && firebaseAuth?.currentUser);
}

// ---------------------------------------------------------------------------
// Proposals & Deterministic 1-Per-User Citizen Ratings in Cloud Firestore
// ---------------------------------------------------------------------------
export async function listProposalsFromFirestore(uid?: string | null): Promise<Proposal[] | null> {
  if (!firestoreDb || !firebaseAuth?.currentUser) return null;
  const q = query(collection(firestoreDb, 'proposals'), orderBy('proposal_date', 'desc'), limit(250));
  const snap = await getDocs(q);
  if (snap.empty) return [];

  const proposals: Proposal[] = snap.docs.map((d) => ({
    ...(d.data() as Proposal),
    proposal_id: d.id,
  }));

  if (uid) {
    await Promise.all(
      proposals.map(async (p) => {
        try {
          const rSnap = await getDoc(doc(firestoreDb!, 'proposal_ratings', `${p.proposal_id}_${uid}`));
          if (rSnap.exists()) {
            p.user_rating = Number(rSnap.data().rating);
          } else {
            p.user_rating = null;
          }
        } catch {
          p.user_rating = null;
        }
      })
    );
  }
  return proposals;
}

export async function syncProposalToFirestore(proposal: Proposal): Promise<void> {
  if (!isFirestoreActiveForWrite() || !firestoreDb) return;
  const ref = doc(firestoreDb, 'proposals', proposal.proposal_id);
  await setDoc(
    ref,
    {
      ...proposal,
      updatedAt: new Date().toISOString(),
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function updateProposalInFirestore(proposalId: string, updates: ProposalUpdateInput): Promise<void> {
  if (!isFirestoreActiveForWrite() || !firestoreDb) return;
  const ref = doc(firestoreDb, 'proposals', proposalId);
  await setDoc(
    ref,
    {
      ...updates,
      updatedAt: new Date().toISOString(),
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function updateProposalComplianceInFirestore(
  proposalId: string,
  updates: ProposalComplianceUpdateInput
): Promise<void> {
  if (!isFirestoreActiveForWrite() || !firestoreDb) return;
  const ref = doc(firestoreDb, 'proposals', proposalId);
  await setDoc(
    ref,
    {
      ...updates,
      updatedAt: new Date().toISOString(),
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function deleteProposalInFirestore(proposalId: string): Promise<void> {
  if (!isFirestoreActiveForWrite() || !firestoreDb) return;
  await deleteDoc(doc(firestoreDb, 'proposals', proposalId));
}

export async function rateProposalInFirestore(
  proposal: Proposal,
  uid: string,
  username: string,
  rating: number,
  comment?: string
): Promise<ProposalRatingResponse> {
  if (!firestoreDb || !firebaseAuth?.currentUser) {
    throw new Error('Authentication required. Please sign in to rate proposals.');
  }

  const propRef = doc(firestoreDb, 'proposals', proposal.proposal_id);
  const ratingDocId = `${proposal.proposal_id}_${uid}`;
  const ratingRef = doc(firestoreDb, 'proposal_ratings', ratingDocId);

  const result = await runTransaction(firestoreDb, async (tx) => {
    const existingRating = await tx.get(ratingRef);
    if (existingRating.exists()) {
      throw new Error('You have already rated this proposal. Only one rating per user is permitted.');
    }

    const propSnap = await tx.get(propRef);
    const currentData = propSnap.exists() ? (propSnap.data() as Proposal) : proposal;
    const prevCount = Number(currentData.rating_count || 0);
    const prevAvg = Number(currentData.average_rating || 0);
    const newCount = prevCount + 1;
    const newAvg = Number(((prevAvg * prevCount + rating) / newCount).toFixed(2));
    const nowIso = new Date().toISOString();

    tx.set(ratingRef, {
      proposal_id: proposal.proposal_id,
      uid,
      username,
      rating,
      comment: comment?.trim() || null,
      createdAt: nowIso,
      serverCreatedAt: serverTimestamp(),
    });

    if (propSnap.exists()) {
      tx.update(propRef, {
        average_rating: newAvg,
        rating_count: newCount,
        updatedAt: nowIso,
        serverUpdatedAt: serverTimestamp(),
      });
    } else {
      tx.set(
        propRef,
        {
          ...currentData,
          proposal_id: proposal.proposal_id,
          average_rating: newAvg,
          rating_count: newCount,
          updatedAt: nowIso,
          serverUpdatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }

    return {
      proposal_id: proposal.proposal_id,
      user_id: uid,
      username,
      rating,
      comment: comment?.trim() || undefined,
      average_rating: newAvg,
      rating_count: newCount,
      user_rating: rating,
      created_at: nowIso,
    } satisfies ProposalRatingResponse;
  });

  return result;
}

// ---------------------------------------------------------------------------
// e-GP Tenders, FY ADP Releases & Citizen GRS Tickets
// ---------------------------------------------------------------------------
export async function syncTenderToFirestore(pkg: TenderPackage): Promise<void> {
  if (!isFirestoreActiveForWrite() || !firestoreDb) return;
  await setDoc(
    doc(firestoreDb, 'tenders', pkg.id),
    {
      ...pkg,
      updated_at: pkg.updated_at || new Date().toISOString(),
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function createTenderInFirestore(input: TenderCreateInput & { id: string }): Promise<void> {
  if (!isFirestoreActiveForWrite() || !firestoreDb) return;
  await setDoc(doc(firestoreDb, 'tenders', input.id), {
    ...input,
    project_id: input.project_id?.trim() || null,
    contractor_name: input.contractor_name?.trim() || null,
    awarded_date: input.awarded_date?.trim() || null,
    performance_security_pct: input.performance_security_pct ?? 10,
    stage: input.stage || 'NIT Published',
    milestone_pct: input.milestone_pct ?? 0,
    ipc_billed_cr: input.ipc_billed_cr ?? 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    serverUpdatedAt: serverTimestamp(),
  });
}

export async function updateTenderInFirestore(tenderId: string, updates: TenderUpdateInput): Promise<void> {
  if (!isFirestoreActiveForWrite() || !firestoreDb) return;
  await setDoc(
    doc(firestoreDb, 'tenders', tenderId),
    {
      ...updates,
      updated_at: new Date().toISOString(),
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function listTendersFromFirestore(): Promise<TenderPackage[] | null> {
  if (!firestoreDb || !firebaseAuth?.currentUser) return null;
  const q = query(collection(firestoreDb, 'tenders'), orderBy('updated_at', 'desc'), limit(150));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...(d.data() as TenderPackage), id: d.id }));
}

export async function syncAdpReleaseToFirestore(rel: AdpRelease): Promise<void> {
  if (!isFirestoreActiveForWrite() || !firestoreDb) return;
  await setDoc(
    doc(firestoreDb, 'adp_releases', rel.id),
    {
      ...rel,
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function createAdpReleaseInFirestore(input: AdpReleaseCreateInput & { id: string; rdpp_status: string }): Promise<void> {
  if (!isFirestoreActiveForWrite() || !firestoreDb) return;
  await setDoc(doc(firestoreDb, 'adp_releases', input.id), {
    ...input,
    release_date: input.release_date || new Date().toISOString().split('T')[0],
    created_at: new Date().toISOString(),
    serverUpdatedAt: serverTimestamp(),
  });
}

export async function syncCivicIssueToFirestore(issue: CivicIssue): Promise<void> {
  if (!isFirestoreActiveForWrite() || !firestoreDb) return;
  await setDoc(
    doc(firestoreDb, 'civic_issues', issue.id),
    {
      ...issue,
      citizen_phone: null,
      uid: firebaseAuth?.currentUser?.uid || null,
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function updateCivicIssueInFirestore(
  issueId: string,
  updates: Partial<CivicIssueStatusUpdateInput> & { escalated?: boolean; upvotes?: number }
): Promise<void> {
  if (!isFirestoreActiveForWrite() || !firestoreDb) return;
  await updateDoc(doc(firestoreDb, 'civic_issues', issueId), {
    ...updates,
    updated_at: new Date().toISOString(),
    serverUpdatedAt: serverTimestamp(),
  });
}

export function subscribeProposalsSnapshot(
  onUpdate: (items: Proposal[]) => void
): Unsubscribe {
  if (!firestoreDb || !firebaseAuth?.currentUser) return () => {};
  const q = query(collection(firestoreDb, 'proposals'), orderBy('proposal_date', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => ({ ...(d.data() as Proposal), proposal_id: d.id }));
      if (rows.length > 0) onUpdate(rows);
    },
    () => {
      // Ignore permission errors before profile/rules sync
    }
  );
}
