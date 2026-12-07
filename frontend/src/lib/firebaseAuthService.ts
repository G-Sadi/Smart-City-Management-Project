import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  onAuthStateChanged,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  getDocs,
  query,
  orderBy,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { firebaseAuth, firestoreDb, googleProvider, isFirebaseConfigured } from './firebase';
import type { User, FirebaseUserProfile, RoleElevationRequest } from '../types';

function mapProfileToAppUser(uid: string, fbUser: FirebaseUser, profile?: Partial<FirebaseUserProfile> | null): User {
  const role = String(profile?.role || 'APP').toUpperCase();
  const displayName = profile?.displayName || fbUser.displayName || fbUser.email?.split('@')[0] || 'User';
  const email = profile?.email || fbUser.email || '';
  return {
    user_id: uid,
    username: email || displayName,
    email,
    displayName,
    role,
    agency: profile?.agency || undefined,
    committee:
      profile?.committee ||
      (role === 'SYSADMIN'
        ? 'Firebase Verified System Admin'
        : role === 'ECNEC'
        ? 'ECNEC Approving Official'
        : role === 'MOP'
        ? 'Ministry of Planning Official'
        : role.startsWith('EXEC')
        ? `Executing Official (${profile?.agency || 'LGD'})`
        : 'Citizen Public Assessor'),
    auth_provider: 'firebase',
    photoURL: fbUser.photoURL || undefined,
  };
}

async function ensureUserProfileDoc(fbUser: FirebaseUser, displayNameOverride?: string): Promise<FirebaseUserProfile> {
  if (!firestoreDb) {
    throw new Error('Cloud Firestore is not initialized. Check your VITE_FIREBASE_* config.');
  }
  const userRef = doc(firestoreDb, 'users', fbUser.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) {
    return snap.data() as FirebaseUserProfile;
  }

  // Strictly default every newly created profile to Citizen ('APP') — never self-escalate
  const newProfile: FirebaseUserProfile = {
    uid: fbUser.uid,
    email: fbUser.email || '',
    displayName: displayNameOverride || fbUser.displayName || fbUser.email?.split('@')[0] || 'Civic Citizen',
    role: 'APP',
    agency: null,
    committee: 'Citizen Public Assessor',
    verified: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await setDoc(userRef, {
    ...newProfile,
    serverUpdatedAt: serverTimestamp(),
  });

  return newProfile;
}

async function bridgeBackendSession(fbUser: FirebaseUser, fallbackUser: User): Promise<{ user: User; token?: string }> {
  const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';
  try {
    const idToken = await fbUser.getIdToken();
    const res = await fetch(`${API_BASE}/auth/firebase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id_token: idToken,
        display_name: fallbackUser.displayName || fallbackUser.username,
      }),
    });
    if (res.ok) {
      const payload = await res.json();
      if (payload?.access_token) {
        localStorage.setItem('civicgrid_token', payload.access_token);
      }
      // Preserve Firestore Admin/Agency role when backend isn't using custom claims
      const mergedUser: User = {
        ...fallbackUser,
        ...(payload?.user || {}),
        role: fallbackUser.role !== 'APP' ? fallbackUser.role : (payload?.user?.role || fallbackUser.role),
        agency: fallbackUser.agency || payload?.user?.agency,
        auth_provider: 'firebase',
      };
      localStorage.setItem('civicgrid_user', JSON.stringify(mergedUser));
      return { user: mergedUser, token: payload?.access_token };
    }
  } catch {
    // FastAPI offline — standalone Firebase / GitHub Pages mode proceeds cleanly
  }
  localStorage.setItem('civicgrid_user', JSON.stringify(fallbackUser));
  return { user: fallbackUser };
}

export async function registerCitizenWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  if (!isFirebaseConfigured || !firebaseAuth || !firestoreDb) {
    throw new Error('Firebase is not configured yet. Add VITE_FIREBASE_* variables to .env.local or configure in settings.');
  }
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName.trim() || cleanEmail.split('@')[0];
  const cred = await createUserWithEmailAndPassword(firebaseAuth, cleanEmail, password);
  await updateProfile(cred.user, { displayName: cleanName });
  const profile = await ensureUserProfileDoc(cred.user, cleanName);
  const appUser = mapProfileToAppUser(cred.user.uid, cred.user, profile);
  const bridged = await bridgeBackendSession(cred.user, appUser);
  return bridged.user;
}

export async function signInWithFirebaseEmail(
  email: string,
  password: string,
  portalMode: 'citizen' | 'admin'
): Promise<User> {
  if (!isFirebaseConfigured || !firebaseAuth || !firestoreDb) {
    throw new Error('Firebase is not configured yet. Add VITE_FIREBASE_* variables to .env.local.');
  }
  const cred = await signInWithEmailAndPassword(firebaseAuth, email.trim().toLowerCase(), password);
  const profile = await ensureUserProfileDoc(cred.user);

  if (portalMode === 'admin') {
    const r = String(profile.role || 'APP').toUpperCase();
    if (r === 'APP' || r === 'CITIZEN') {
      await signOut(firebaseAuth);
      throw new Error(
        'Access Denied: This Firebase account holds Citizen privileges only. Ask a System Administrator to grant Officer/Admin clearance in the Admin Directory.'
      );
    }
  }

  const appUser = mapProfileToAppUser(cred.user.uid, cred.user, profile);
  const bridged = await bridgeBackendSession(cred.user, appUser);
  return bridged.user;
}

export async function signInCitizenWithGoogle(): Promise<User> {
  if (!isFirebaseConfigured || !firebaseAuth || !firestoreDb || !googleProvider) {
    throw new Error('Firebase Google Auth is not configured yet. Add VITE_FIREBASE_* variables to .env.local.');
  }
  const cred = await signInWithPopup(firebaseAuth, googleProvider);
  const profile = await ensureUserProfileDoc(cred.user);
  const appUser = mapProfileToAppUser(cred.user.uid, cred.user, profile);
  const bridged = await bridgeBackendSession(cred.user, appUser);
  return bridged.user;
}

export async function sendFirebasePasswordReset(email: string): Promise<void> {
  if (!isFirebaseConfigured || !firebaseAuth) {
    throw new Error('Firebase Auth is not configured yet.');
  }
  await sendPasswordResetEmail(firebaseAuth, email.trim().toLowerCase());
}

export async function signOutFirebaseSession(): Promise<void> {
  if (firebaseAuth) {
    try {
      await signOut(firebaseAuth);
    } catch {
      // ignore signout network errors
    }
  }
}

export async function submitOfficerRoleRequest(
  user: User,
  requestedRole: string,
  requestedAgency: string,
  designation: string
): Promise<void> {
  if (!firestoreDb || !firebaseAuth?.currentUser) {
    throw new Error('You must be signed in with Firebase Auth to request official role clearance.');
  }
  const uid = firebaseAuth.currentUser.uid;
  const reqRef = doc(firestoreDb, 'role_requests', uid);
  const payload: RoleElevationRequest = {
    uid,
    email: user.email || firebaseAuth.currentUser.email || '',
    displayName: user.displayName || user.username,
    requestedRole,
    requestedAgency: requestedRole === 'EXEC' ? requestedAgency || 'LGD' : null,
    designation: designation.trim() || 'Municipal / Ministry Official',
    status: 'Pending',
    createdAt: new Date().toISOString(),
  };
  await setDoc(reqRef, {
    ...payload,
    serverCreatedAt: serverTimestamp(),
  });
}

export async function listFirestoreUsers(): Promise<FirebaseUserProfile[]> {
  if (!firestoreDb) return [];
  const q = query(collection(firestoreDb, 'users'), orderBy('createdAt', 'desc'), limit(100));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ ...(d.data() as FirebaseUserProfile), uid: d.id }));
}

export async function listRoleRequests(): Promise<RoleElevationRequest[]> {
  if (!firestoreDb) return [];
  const q = query(collection(firestoreDb, 'role_requests'), orderBy('createdAt', 'desc'), limit(50));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ ...(d.data() as RoleElevationRequest), uid: d.id }));
}

export async function assignFirestoreUserRole(
  targetUid: string,
  role: string,
  agency: string | null,
  reviewerUsername: string
): Promise<void> {
  if (!firestoreDb) {
    throw new Error('Cloud Firestore is not connected.');
  }
  const userRef = doc(firestoreDb, 'users', targetUid);
  const cleanRole = role.toUpperCase();
  const committeeMap: Record<string, string> = {
    SYSADMIN: 'System Administrator (Firestore Verified)',
    ECNEC: 'Executive Committee of the National Economic Council',
    MOP: 'Ministry of Planning',
    EXEC: `Executing Official (${agency || 'LGD'})`,
    APP: 'Citizen Public Assessor',
  };
  await updateDoc(userRef, {
    role: cleanRole,
    agency: cleanRole === 'EXEC' ? (agency || 'LGD') : null,
    committee: committeeMap[cleanRole] || 'CivicGrid User',
    updatedAt: new Date().toISOString(),
    serverUpdatedAt: serverTimestamp(),
  });

  // Mark pending role request approved if present
  try {
    const reqRef = doc(firestoreDb, 'role_requests', targetUid);
    const reqSnap = await getDoc(reqRef);
    if (reqSnap.exists()) {
      await updateDoc(reqRef, {
        status: cleanRole === 'APP' ? 'Rejected' : 'Approved',
        reviewedBy: reviewerUsername,
        reviewedAt: new Date().toISOString(),
      });
    }
  } catch {
    // role_requests doc optional
  }
}

export function subscribeFirebaseAuthSession(onUserChanged: (user: User | null) => void): () => void {
  if (!firebaseAuth || !firestoreDb) {
    return () => {};
  }
  return onAuthStateChanged(firebaseAuth, async (fbUser) => {
    if (!fbUser) {
      return;
    }
    try {
      const profile = await ensureUserProfileDoc(fbUser);
      const appUser = mapProfileToAppUser(fbUser.uid, fbUser, profile);
      localStorage.setItem('civicgrid_user', JSON.stringify(appUser));
      onUserChanged(appUser);
    } catch {
      const fallback = mapProfileToAppUser(fbUser.uid, fbUser, null);
      onUserChanged(fallback);
    }
  });
}
