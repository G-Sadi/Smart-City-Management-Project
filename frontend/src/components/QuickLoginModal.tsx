import React, { useState } from 'react';
import {
  X, ShieldCheck, CheckCircle2, User, ArrowRight,
  Landmark, HardHat, LogOut, Check, Flame, Mail, Lock,
  KeyRound, UserPlus, AlertCircle, Settings2, Send
} from 'lucide-react';
import { User as UserType } from '../types';
import civicgridLogo from '../assets/civicgrid-logo.png';
import { api } from '../api';
import { isFirebaseConfigured, strictFirebaseAuth, saveLocalFirebaseOverride, firebaseProjectId } from '../lib/firebase';
import {
  registerCitizenWithEmail,
  signInWithFirebaseEmail,
  signInCitizenWithGoogle,
  sendFirebasePasswordReset,
  submitOfficerRoleRequest,
} from '../lib/firebaseAuthService';
import { isCitizenRole } from '../utils/rbac';

interface QuickLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: UserType | null;
  onLoginSuccess: (user: UserType) => void;
  onLogout?: () => void;
}

export const QuickLoginModal: React.FC<QuickLoginModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onLoginSuccess,
  onLogout,
}) => {
  const [authTab, setAuthTab] = useState<'firebase' | 'demo'>(
    strictFirebaseAuth || isFirebaseConfigured ? 'firebase' : 'demo'
  );
  const [fbMode, setFbMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [portalMode, setPortalMode] = useState<'citizen' | 'admin'>('citizen');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [fbBusy, setFbBusy] = useState(false);
  const [fbError, setFbError] = useState<string | null>(null);
  const [fbSuccess, setFbSuccess] = useState<string | null>(null);

  // Officer clearance request state (for authenticated Firebase Citizens)
  const [showRoleRequest, setShowRoleRequest] = useState(false);
  const [reqRole, setReqRole] = useState<'EXEC' | 'MOP' | 'ECNEC'>('EXEC');
  const [reqAgency, setReqAgency] = useState('LGD');
  const [reqDesignation, setReqDesignation] = useState('');

  // Optional developer Firebase config bridge (when .env.local isn't compiled in)
  const [showConfigForm, setShowConfigForm] = useState(false);
  const [cfgApiKey, setCfgApiKey] = useState('');
  const [cfgAuthDomain, setCfgAuthDomain] = useState('');
  const [cfgProjectId, setCfgProjectId] = useState('');

  if (!isOpen) return null;

  const roles = [
    {
      roleType: 'SYSADMIN',
      expectedUsername: 'admin',
      title: 'System Administrator',
      badge: 'Admin Access',
      badgeColor: 'bg-purple-100 text-purple-800 dark:bg-purple-900/60 dark:text-purple-300',
      icon: ShieldCheck,
      desc: 'Full CRUD across agencies, constraints, proposals & projects; Audit Chain & DB Watcher control.',
    },
    {
      roleType: 'EXEC_LGD',
      expectedUsername: 'lgd_officer',
      title: 'Executing Official (LGD)',
      badge: 'Agency: LGD',
      badgeColor: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300',
      icon: HardHat,
      desc: 'Local Government Division. Create, edit, update status of DPP proposals & report field progress.',
    },
    {
      roleType: 'ECNEC',
      expectedUsername: 'ecnec_officer',
      title: 'ECNEC Approving Official',
      badge: 'Authority > 50 Cr',
      badgeColor: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
      icon: Landmark,
      desc: 'Executive Committee of the National Economic Council. Reviews & approves major mega-projects (> 50 Cr Tk).',
    },
    {
      roleType: 'MOP',
      expectedUsername: 'mop_officer',
      title: 'Ministry of Planning (MOP)',
      badge: 'Authority <= 50 Cr',
      badgeColor: 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300',
      icon: CheckCircle2,
      desc: 'Planning Commission desk. Reviews and approves medium-scale municipal proposals (<= 50 Cr Tk).',
    },
    {
      roleType: 'EXEC_MOEDU',
      expectedUsername: 'moedu_officer',
      title: 'Executing Official (MOEDU)',
      badge: 'Agency: MOEDU',
      badgeColor: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300',
      icon: HardHat,
      desc: 'Ministry of Education. Drafts school DPPs and updates educational facility progress.',
    },
    {
      roleType: 'EXEC_PWD',
      expectedUsername: 'pwd_officer',
      title: 'Executing Official (PWD)',
      badge: 'Agency: PWD',
      badgeColor: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300',
      icon: HardHat,
      desc: 'Public Works Department. Manages civil structures and yearly funding caps.',
    },
    {
      roleType: 'CITIZEN_A',
      expectedUsername: 'citizen',
      title: 'Citizen A (Public Portal)',
      badge: 'Citizen Account #1',
      badgeColor: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300',
      icon: User,
      desc: 'Read-only access to proposals + single star rating per proposal, GIS maps & civic issue reporting.',
    },
    {
      roleType: 'CITIZEN_B',
      expectedUsername: 'citizen_b',
      title: 'Citizen B (Public Portal)',
      badge: 'Citizen Account #2',
      badgeColor: 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-300',
      icon: User,
      desc: 'Independent second Citizen account to verify multi-user proposal rating counts and isolated lock states.',
    },
  ];

  const handleSelectRole = async (roleType: string) => {
    try {
      const res = await api.quickLogin(roleType);
      onLoginSuccess(res.user);
      onClose();
    } catch (err: any) {
      alert(`Quick login failed: ${err.message}`);
    }
  };

  const handleFirebaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFbError(null);
    setFbSuccess(null);
    setFbBusy(true);
    try {
      if (fbMode === 'reset') {
        await sendFirebasePasswordReset(email);
        setFbSuccess('Password reset email dispatched. Check your inbox to reset credentials.');
        return;
      }
      if (fbMode === 'signup') {
        const u = await registerCitizenWithEmail(email, password, displayName);
        onLoginSuccess(u);
        onClose();
        return;
      }
      const u = await signInWithFirebaseEmail(email, password, portalMode);
      onLoginSuccess(u);
      onClose();
    } catch (err: any) {
      setFbError(err?.message || 'Firebase authentication failed.');
    } finally {
      setFbBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setFbError(null);
    setFbSuccess(null);
    setFbBusy(true);
    try {
      const u = await signInCitizenWithGoogle();
      onLoginSuccess(u);
      onClose();
    } catch (err: any) {
      setFbError(err?.message || 'Google Sign-In failed.');
    } finally {
      setFbBusy(false);
    }
  };

  const handleSubmitRoleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setFbBusy(true);
    setFbError(null);
    setFbSuccess(null);
    try {
      await submitOfficerRoleRequest(currentUser, reqRole, reqAgency, reqDesignation);
      setFbSuccess('Role elevation request sent to System Administrator for verification.');
      setShowRoleRequest(false);
    } catch (err: any) {
      setFbError(err?.message || 'Failed to submit role clearance request.');
    } finally {
      setFbBusy(false);
    }
  };

  const handleSaveFirebaseConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfgApiKey.trim() || !cfgAuthDomain.trim() || !cfgProjectId.trim()) return;
    saveLocalFirebaseOverride({
      apiKey: cfgApiKey.trim(),
      authDomain: cfgAuthDomain.trim(),
      projectId: cfgProjectId.trim(),
    });
    window.location.reload();
  };

  const handleSignOut = () => {
    api.logout();
    onLogout?.();
    onClose();
  };

  const activeUsername = currentUser?.username?.toLowerCase() || 'guest';
  const showRoleRequestPanel =
    currentUser?.auth_provider === 'firebase' && isCitizenRole(currentUser);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full max-w-2xl max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/50">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center space-x-2">
              <img src={civicgridLogo} alt="CivicGrid" className="w-5 h-5 rounded-md object-cover ring-1 ring-emerald-500/30" />
              <span>CivicGrid • Identity & Role Access Portal</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {strictFirebaseAuth
                ? 'Production Firebase Authentication enabled.'
                : 'Sign in with Firebase Cloud Auth or test roles in Instant Demo Mode.'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Provider Switcher */}
        {!strictFirebaseAuth && (
          <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center space-x-2 bg-slate-50/40 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setAuthTab('demo')}
              className={`px-3.5 py-2 text-xs font-bold border-b-2 transition cursor-pointer ${
                authTab === 'demo'
                  ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Demo Quick Role Switcher (8 Personas)
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('firebase')}
              className={`px-3.5 py-2 text-xs font-bold border-b-2 transition flex items-center space-x-1.5 cursor-pointer ${
                authTab === 'firebase'
                  ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-amber-500" />
              <span>Firebase Live Auth</span>
              {isFirebaseConfigured && (
                <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                  Connected
                </span>
              )}
            </button>
          </div>
        )}

        <div className="p-5 overflow-y-auto space-y-4">
          {authTab === 'firebase' ? (
            <div className="space-y-4">
              {!isFirebaseConfigured ? (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-3 text-xs">
                  <div className="flex items-start space-x-2.5">
                    <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold text-amber-900 dark:text-amber-200">
                        Firebase Project Configuration Not Detected Yet
                      </p>
                      <p className="text-amber-800/90 dark:text-amber-300/90 leading-relaxed">
                        Copy <code className="font-mono px-1 bg-amber-100 dark:bg-amber-900 rounded">frontend/.env.example</code> to{' '}
                        <code className="font-mono px-1 bg-amber-100 dark:bg-amber-900 rounded">frontend/.env.local</code> with your Firebase Web API keys, or configure a browser runtime override below.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowConfigForm(!showConfigForm)}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center space-x-1.5 transition cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>{showConfigForm ? 'Hide Runtime Setup' : 'Configure Local Firebase Bridge'}</span>
                  </button>

                  {showConfigForm && (
                    <form onSubmit={handleSaveFirebaseConfig} className="grid grid-cols-1 gap-2.5 pt-2 border-t border-amber-200 dark:border-amber-800">
                      <input
                        type="text"
                        required
                        placeholder="VITE_FIREBASE_API_KEY"
                        value={cfgApiKey}
                        onChange={(e) => setCfgApiKey(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                      />
                      <input
                        type="text"
                        required
                        placeholder="VITE_FIREBASE_AUTH_DOMAIN (e.g. your-app.firebaseapp.com)"
                        value={cfgAuthDomain}
                        onChange={(e) => setCfgAuthDomain(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                      />
                      <input
                        type="text"
                        required
                        placeholder="VITE_FIREBASE_PROJECT_ID"
                        value={cfgProjectId}
                        onChange={(e) => setCfgProjectId(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                      />
                      <button
                        type="submit"
                        className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                      >
                        Save & Reload Firebase Client
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Status Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs">
                    <span className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center space-x-1.5">
                      <Flame className="w-3.5 h-3.5 text-amber-500" />
                      <span>Connected Project: <strong className="font-mono">{firebaseProjectId}</strong></span>
                    </span>
                    <div className="flex items-center space-x-1">
                      <button
                        type="button"
                        onClick={() => { setFbMode('signin'); setFbError(null); setFbSuccess(null); }}
                        className={`px-2.5 py-1 rounded-lg font-semibold ${fbMode === 'signin' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => { setFbMode('signup'); setPortalMode('citizen'); setFbError(null); setFbSuccess(null); }}
                        className={`px-2.5 py-1 rounded-lg font-semibold ${fbMode === 'signup' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
                      >
                        Citizen Sign Up
                      </button>
                    </div>
                  </div>

                  {/* Portal Type Selector on Sign In */}
                  {fbMode === 'signin' && (
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setPortalMode('citizen')}
                        className={`p-2.5 rounded-xl border font-semibold flex items-center justify-center space-x-1.5 transition cursor-pointer ${
                          portalMode === 'citizen'
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>Citizen Public Portal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPortalMode('admin')}
                        className={`p-2.5 rounded-xl border font-semibold flex items-center justify-center space-x-1.5 transition cursor-pointer ${
                          portalMode === 'admin'
                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Government / Officer Login</span>
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleFirebaseSubmit} className="space-y-3 text-xs">
                    {fbMode === 'signup' && (
                      <div>
                        <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Full Name *</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g., Tanvir Ahmed"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    )}

                    <div>
                      <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Email Address *</label>
                      <div className="relative">
                        <Mail className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                        <input
                          type="email"
                          required
                          placeholder="name@civicgrid.gov.bd"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    {fbMode !== 'reset' && (
                      <div>
                        <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Password *</label>
                        <div className="relative">
                          <KeyRound className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                          <input
                            type="password"
                            required
                            minLength={6}
                            placeholder="Minimum 6 characters"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </div>
                    )}

                    {fbError && (
                      <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-center space-x-2">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>{fbError}</span>
                      </div>
                    )}
                    {fbSuccess && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 flex items-center space-x-2">
                        <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                        <span>{fbSuccess}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="submit"
                        disabled={fbBusy}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center space-x-2 shadow-sm disabled:opacity-50 cursor-pointer"
                      >
                        {fbMode === 'signup' ? <UserPlus className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                        <span>
                          {fbBusy
                            ? 'Authenticating...'
                            : fbMode === 'signup'
                            ? 'Create Verified Citizen Account'
                            : fbMode === 'reset'
                            ? 'Send Password Reset Email'
                            : portalMode === 'admin'
                            ? 'Sign In to Government Desk'
                            : 'Sign In as Citizen'}
                        </span>
                      </button>

                      {fbMode === 'signin' && portalMode === 'citizen' && (
                        <button
                          type="button"
                          onClick={handleGoogleSignIn}
                          disabled={fbBusy}
                          className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-slate-800 dark:text-slate-200 transition cursor-pointer"
                        >
                          Continue with Google
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                      <button
                        type="button"
                        onClick={() => setFbMode(fbMode === 'reset' ? 'signin' : 'reset')}
                        className="hover:text-emerald-600 underline cursor-pointer"
                      >
                        {fbMode === 'reset' ? 'Back to Sign In' : 'Forgot password?'}
                      </button>
                      <span>New signups default strictly to Citizen (APP)</span>
                    </div>
                  </form>
                </div>
              )}

              {/* Officer Clearance Request Form for Signed-In Firebase Citizens */}
              {showRoleRequestPanel && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      Are you a Ministry / Agency Official?
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowRoleRequest(!showRoleRequest)}
                      className="text-indigo-600 dark:text-indigo-400 font-semibold underline cursor-pointer"
                    >
                      {showRoleRequest ? 'Cancel' : 'Request Officer Clearance'}
                    </button>
                  </div>

                  {showRoleRequest && (
                    <form onSubmit={handleSubmitRoleRequest} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                      <select
                        value={reqRole}
                        onChange={(e) => setReqRole(e.target.value as any)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                      >
                        <option value="EXEC">Executing Agency (EXEC)</option>
                        <option value="MOP">Planning Ministry (MOP)</option>
                        <option value="ECNEC">ECNEC Authority</option>
                      </select>
                      {reqRole === 'EXEC' ? (
                        <select
                          value={reqAgency}
                          onChange={(e) => setReqAgency(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                        >
                          <option value="LGD">LGD</option>
                          <option value="MOEDU">MOEDU</option>
                          <option value="PWD">PWD</option>
                        </select>
                      ) : (
                        <input
                          type="text"
                          placeholder="Designation / Ministry Wing"
                          value={reqDesignation}
                          onChange={(e) => setReqDesignation(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                        />
                      )}
                      <button
                        type="submit"
                        disabled={fbBusy}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center justify-center space-x-1 cursor-pointer"
                      >
                        <Send className="w-3 h-3" />
                        <span>Submit Request</span>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {roles.map((r) => {
                const Icon = r.icon;
                const isActive = activeUsername === r.expectedUsername;
                return (
                  <div
                    key={r.roleType}
                    onClick={() => handleSelectRole(r.roleType)}
                    className={`p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between group shadow-sm ${
                      isActive
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-500'
                        : 'border-slate-200 dark:border-slate-700 hover:border-emerald-500 bg-white dark:bg-slate-800 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20'
                    }`}
                  >
                    <div className="flex items-start space-x-3">
                      <div
                        className={`p-2 rounded-lg transition ${
                          isActive
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 group-hover:bg-emerald-600 group-hover:text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition">
                            {r.title}
                          </h4>
                          <span className={`text-[10px] font-semibold px-2 py-0.2 rounded-full ${r.badgeColor}`}>
                            {r.badge}
                          </span>
                          {isActive && (
                            <span className="inline-flex items-center space-x-1 text-[10px] font-bold px-2 py-0.2 rounded-full bg-emerald-600 text-white">
                              <Check className="w-2.5 h-2.5" />
                              <span>Active</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                          {r.desc}
                        </p>
                      </div>
                    </div>

                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-1 transition flex-shrink-0 ml-2" />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            Signed in as:{' '}
            <strong className="text-slate-800 dark:text-slate-200 font-mono">
              {currentUser?.displayName || activeUsername}
            </strong>
            {currentUser?.auth_provider === 'firebase' && (
              <span className="ml-1.5 text-[10px] px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-semibold">
                Firebase
              </span>
            )}
          </span>
          {activeUsername !== 'guest' && (
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-rose-400 text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 font-semibold flex items-center space-x-1.5 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out (Guest View)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
