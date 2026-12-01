import React, { useState } from 'react';
import { Star, Lock, CheckCircle2, AlertCircle, Send, LogIn, ShieldCheck } from 'lucide-react';
import { Proposal, User } from '../types';
import { api } from '../api';
import { canRateProposal } from '../utils/rbac';
import { useLanguage } from '../context/LanguageContext';

interface ProposalRatingWidgetProps {
  proposal: Proposal;
  user: User | null;
  onRated: (updatedStats: {
    proposal_id: string;
    average_rating: number | null;
    rating_count: number;
    user_rating: number | null;
  }) => void;
  onOpenQuickLogin?: () => void;
}

const RATING_LABELS: Record<number, { en: string; bn: string }> = {
  1: { en: 'Poor / Needs Urgent Rethink', bn: 'দুর্বল / জরুরি পুনর্বিবেচনা প্রয়োজন' },
  2: { en: 'Fair / Minor Concerns', bn: 'মোটামুটি / কিছু উদ্বেগ রয়েছে' },
  3: { en: 'Acceptable / Standard Utility', bn: 'গ্রহণযোগ্য / মানসম্মত' },
  4: { en: 'Good / Strong Public Benefit', bn: 'ভালো / জনবান্ধব প্রকল্প' },
  5: { en: 'Excellent / High Civic Priority', bn: 'চমৎকার / সর্বোচ্চ জনগুরুত্বপূর্ণ' },
};

export const ProposalRatingWidget: React.FC<ProposalRatingWidgetProps> = ({
  proposal,
  user,
  onRated,
  onOpenQuickLogin,
}) => {
  const { isBn } = useLanguage();
  const isAuth = canRateProposal(user);
  const userRating = proposal.user_rating ?? null;
  const hasRated = userRating !== null && userRating !== undefined;
  const avgRating = proposal.average_rating ?? null;
  const totalCount = proposal.rating_count ?? 0;

  const stateKey = `${proposal.proposal_id}::${user?.username || 'guest'}::${userRating ?? ''}`;
  const [prevKey, setPrevKey] = useState(stateKey);
  const [selectedStars, setSelectedStars] = useState<number>(userRating ?? 5);
  const [hoverStars, setHoverStars] = useState<number | null>(null);
  const [comment, setComment] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState<boolean>(false);

  if (prevKey !== stateKey) {
    setPrevKey(stateKey);
    setErrorMsg(null);
    setJustSubmitted(false);
    setHoverStars(null);
    setSelectedStars(userRating ?? 5);
    setComment('');
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuth || hasRated || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await api.rateProposal(proposal.proposal_id, selectedStars, comment.trim() || undefined);
      setJustSubmitted(true);
      onRated({
        proposal_id: proposal.proposal_id,
        average_rating: res.average_rating,
        rating_count: res.rating_count,
        user_rating: res.user_rating ?? selectedStars,
      });
    } catch (err: any) {
      const msg = err?.message || 'Unable to submit rating.';
      setErrorMsg(msg);
      // If backend says 409 Conflict (already rated), refresh proposal state cleanly
      if (msg.toLowerCase().includes('already rated')) {
        try {
          const fresh = await api.getProposalDetail(proposal.proposal_id);
          onRated({
            proposal_id: proposal.proposal_id,
            average_rating: fresh.average_rating ?? null,
            rating_count: fresh.rating_count ?? 0,
            user_rating: fresh.user_rating ?? null,
          });
        } catch {
          // ignore
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeStars = hasRated ? userRating! : (hoverStars ?? selectedStars);

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-4">
      {/* Header Row with Aggregate Score */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-700/80">
        <div>
          <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center space-x-2">
            <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
            <span>{isBn ? 'নাগরিক মূল্যায়ন ও রেটিং' : 'Public Citizen Rating & Endorsement'}</span>
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn
              ? 'প্রতিটি নাগরিক অ্যাকাউন্ট থেকে প্রতি প্রস্তাবে কেবল একবার রেটিং দেওয়া যাবে।'
              : 'Verified 1-rating-per-person policy linked to your active account.'}
          </p>
        </div>

        {/* Aggregate Average Rating & Count Pill */}
        <div className="flex items-center space-x-2.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xs">
          <div className="flex items-center space-x-1">
            <Star className={`w-4 h-4 ${avgRating ? 'text-amber-400 fill-amber-400' : 'text-slate-300 dark:text-slate-600'}`} />
            <span className="text-sm font-extrabold text-slate-900 dark:text-white font-mono">
              {avgRating !== null ? avgRating.toFixed(1) : '—'}
            </span>
            <span className="text-[11px] text-slate-400">/ 5</span>
          </div>
          <span className="h-3.5 w-[1px] bg-slate-200 dark:bg-slate-700" />
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {totalCount} {totalCount === 1 ? (isBn ? 'টি রেটিং' : 'rating') : (isBn ? 'টি রেটিং' : 'ratings')}
          </span>
        </div>
      </div>

      {/* State A: Unauthenticated Guest (No Unauthenticated Spam) */}
      {!isAuth ? (
        <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start space-x-2.5">
            <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-bold text-amber-900 dark:text-amber-200">
                {isBn ? 'রেটিং দিতে সক্রিয় অ্যাকাউন্ট নির্বাচন করুন' : 'Sign in required to rate this proposal'}
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-300/80 mt-0.5">
                {isBn
                  ? 'ভুয়া রেটিং প্রতিরোধে অনুগ্রহ করে Citizen A বা Citizen B অ্যাকাউন্ট দিয়ে সাইন ইন করুন।'
                  : 'Select an authenticated Citizen account (Citizen A / Citizen B) to submit your single rating.'}
              </p>
            </div>
          </div>
          {onOpenQuickLogin && (
            <button
              type="button"
              onClick={onOpenQuickLogin}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition flex items-center space-x-1.5 flex-shrink-0 shadow-xs cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{isBn ? 'অ্যাকাউন্ট নির্বাচন' : 'Select Account'}</span>
            </button>
          )}
        </div>
      ) : hasRated ? (
        /* State B: Already Rated (Strictly Locked) */
        <div className="p-4 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                {justSubmitted
                  ? (isBn ? 'ধন্যবাদ! আপনার রেটিং সংরক্ষিত হয়েছে।' : 'Thank you! Your rating has been recorded.')
                  : (isBn ? 'আপনি ইতিমধ্যেই এই প্রস্তাবটি রেটিং দিয়েছেন' : 'You have already rated this proposal')}
              </span>
            </div>
            <span className="inline-flex items-center space-x-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-200/80 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200">
              <ShieldCheck className="w-3 h-3" />
              <span>{isBn ? 'রেটিং লকড' : 'Rated • Locked'}</span>
            </span>
          </div>

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center space-x-1.5" aria-label={`Your rating: ${userRating} out of 5 stars`}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`w-5 h-5 ${
                    star <= userRating!
                      ? 'text-amber-400 fill-amber-400'
                      : 'text-slate-300 dark:text-slate-600'
                  }`}
                />
              ))}
              <span className="ml-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                {userRating} / 5 ({isBn ? 'আপনার রেটিং' : `Submitted as ${user?.username}`})
              </span>
            </div>
          </div>
        </div>
      ) : (
        /* State C: Interactive Single-Submission Rating Form */
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
                {isBn ? 'আপনার মূল্যায়ন নির্বাচন করুন (১–৫ তারা):' : `Rate this proposal as ${user?.username}:`}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {RATING_LABELS[activeStars]?.[isBn ? 'bn' : 'en']}
              </span>
            </div>

            <div className="flex items-center space-x-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  disabled={isSubmitting}
                  onMouseEnter={() => setHoverStars(star)}
                  onMouseLeave={() => setHoverStars(null)}
                  onClick={() => setSelectedStars(star)}
                  className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition transform hover:scale-110 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                >
                  <Star
                    className={`w-6 h-6 transition-colors ${
                      star <= activeStars
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-slate-300 dark:text-slate-600'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              disabled={isSubmitting}
              placeholder={
                isBn
                  ? 'সংক্ষিপ্ত মতামত লিখুন (ঐচ্ছিক)...'
                  : 'Optional brief note about this proposal...'
              }
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="flex-1 text-xs px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition flex items-center justify-center space-x-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex-shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {isSubmitting
                  ? (isBn ? 'সংরক্ষণ হচ্ছে...' : 'Submitting...')
                  : (isBn ? `রেটিং জমা দিন (${selectedStars}★)` : `Submit ${selectedStars}★ Rating`)}
              </span>
            </button>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </form>
      )}
    </div>
  );
};
