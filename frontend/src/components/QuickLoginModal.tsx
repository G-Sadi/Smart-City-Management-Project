import React from 'react';
import {
  X, ShieldCheck, CheckCircle2, User, ArrowRight,
  Landmark, HardHat, LogOut, Check
} from 'lucide-react';
import { User as UserType } from '../types';
import civicgridLogo from '../assets/civicgrid-logo.png';
import { api } from '../api';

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
      desc: 'Planning Commission desk. Reviews and approves medium-scale municipal proposals (≤ 50 Cr Tk).',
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

  const handleSignOut = () => {
    api.logout();
    onLogout?.();
    onClose();
  };

  const activeUsername = currentUser?.username?.toLowerCase() || 'guest';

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
              <span>CivicGrid • Role & Account Switcher</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Switch instantaneously between Government Officers, Agencies, and Citizen accounts.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-2.5">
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

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            Signed in as: <strong className="text-slate-800 dark:text-slate-200 font-mono">{activeUsername}</strong>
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
