import type { User } from 'firebase/auth';
import { Award, CheckCircle2, LogIn, RefreshCw, Trophy, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  extractFirstName,
  fetchAllTimeLeaderboards,
  subscribeAllTimeLeaderboards,
} from '../firebase';
import type { LeaderboardEntry, LifetimeProgressView } from '../topics';

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  lifetimeStats: LifetimeProgressView;
  onSignIn: () => void;
}

function getRankBadge(index: number) {
  if (index === 0) {
    return (
      <span className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-400 text-amber-300 font-black text-xs flex items-center justify-center shrink-0">
        1
      </span>
    );
  }
  if (index === 1) {
    return (
      <span className="w-7 h-7 rounded-lg bg-slate-300/15 border border-slate-300/70 text-slate-200 font-black text-xs flex items-center justify-center shrink-0">
        2
      </span>
    );
  }
  if (index === 2) {
    return (
      <span className="w-7 h-7 rounded-lg bg-orange-600/20 border border-orange-400/70 text-orange-300 font-black text-xs flex items-center justify-center shrink-0">
        3
      </span>
    );
  }
  return (
    <span className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 font-bold text-xs flex items-center justify-center shrink-0 tabular-nums">
      {index + 1}
    </span>
  );
}

export function LeaderboardModal({
  open,
  onClose,
  user,
  lifetimeStats,
  onSignIn,
}: LeaderboardModalProps) {
  const [topWins, setTopWins] = useState<LeaderboardEntry[]>([]);
  const [topCorrect, setTopCorrect] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadManual = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAllTimeLeaderboards();
      setTopWins(res.topWins);
      setTopCorrect(res.topCorrect);
    } catch {
      setErrorMsg('Could not load all-time leaderboards. Please try refreshing.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setErrorMsg(null);
    let winsLoaded = false;
    let correctLoaded = false;

    const unsub = subscribeAllTimeLeaderboards(
      (kind, entries) => {
        if (kind === 'wins') {
          setTopWins(entries);
          winsLoaded = true;
        } else {
          setTopCorrect(entries);
          correctLoaded = true;
        }
        if (winsLoaded || correctLoaded) {
          setLoading(false);
        }
      },
      () => {
        setErrorMsg('Unable to sync live leaderboard right now. Try refreshing.');
        setLoading(false);
      }
    );

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      unsub();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const myFirstName = user ? extractFirstName(user) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/90"
      role="dialog"
      aria-modal="true"
      aria-label="All-Time Leaderboards"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-[#0b101d] border-2 border-amber-400/60 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-[#070b14]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/60 flex items-center justify-center text-amber-300 shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-black text-white tracking-wide uppercase truncate">
                All-Time Leaderboards
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Top 10 players by Google Sign-In first name • Total Wins &amp; Correct OST Answers
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadManual}
              disabled={loading}
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs cursor-pointer transition disabled:opacity-50"
              title="Refresh rankings"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs uppercase tracking-wider cursor-pointer transition"
            >
              <X className="w-4 h-4" />
              Back to Court
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-y-contain touch-pan-y p-4 sm:p-5 space-y-4">
          {/* Student Status Banner */}
          {user ? (
            <div className="rounded-xl bg-[#070b14] border border-emerald-500/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-black uppercase text-emerald-300">
                  Your Card
                </span>
                <span className="text-sm font-black text-white truncate">
                  {myFirstName}
                </span>
              </div>
              <div className="flex items-center gap-4 text-xs font-extrabold tabular-nums">
                <span className="text-amber-300">
                  {lifetimeStats.lifetimeWins} {lifetimeStats.lifetimeWins === 1 ? 'Win' : 'Wins'}
                </span>
                <span className="text-slate-600">•</span>
                <span className="text-emerald-400">
                  {lifetimeStats.lifetimeCorrect} Correct Answers
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[#070b14] border border-amber-500/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-300">
                Sign in with Google to post your <strong className="text-white">first name</strong>, wins, and correct answers to the All-Time Top 10.
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs cursor-pointer transition shadow shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign in with Google
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-rose-950/60 border border-rose-500/50 px-4 py-2.5 text-xs text-rose-200 font-semibold">
              {errorMsg}
            </div>
          )}

          {/* Dual Top 10 Boards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Top 10 Total Wins */}
            <div className="rounded-xl bg-[#070b14] border border-amber-500/40 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 bg-amber-950/20 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-400" />
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-amber-300">
                    Top 10 — Total Wins
                  </h3>
                </div>
                <span className="text-[10px] font-bold uppercase text-slate-400">All Modes</span>
              </div>

              {loading && topWins.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">Loading wins rankings...</div>
              ) : topWins.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No wins recorded yet. Finish a match to claim #1!
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {topWins.map((entry, idx) => {
                    const isMe = Boolean(user && entry.uid === user.uid);
                    return (
                      <div
                        key={`wins-${entry.uid}`}
                        className={`px-4 py-2.5 flex items-center justify-between gap-3 ${
                          isMe ? 'bg-amber-500/10' : 'hover:bg-slate-900/40'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {getRankBadge(idx)}
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="text-sm font-extrabold text-white truncate">
                              {entry.firstName}
                            </span>
                            {isMe && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-[10px] font-black uppercase text-amber-200 shrink-0">
                                You
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <span className="text-base font-black text-amber-300">
                            {entry.totalWins}
                          </span>
                          <span className="ml-1 text-[10px] font-bold uppercase text-slate-400">
                            {entry.totalWins === 1 ? 'Win' : 'Wins'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Top 10 Correct Answers */}
            <div className="rounded-xl bg-[#070b14] border border-emerald-500/40 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 bg-emerald-950/20 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-emerald-300">
                    Top 10 — Correct Answers
                  </h3>
                </div>
                <span className="text-[10px] font-bold uppercase text-slate-400">OST Playbook</span>
              </div>

              {loading && topCorrect.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">Loading math rankings...</div>
              ) : topCorrect.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No answers recorded yet. Hit a math timeout to get on the board!
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {topCorrect.map((entry, idx) => {
                    const isMe = Boolean(user && entry.uid === user.uid);
                    return (
                      <div
                        key={`correct-${entry.uid}`}
                        className={`px-4 py-2.5 flex items-center justify-between gap-3 ${
                          isMe ? 'bg-emerald-500/10' : 'hover:bg-slate-900/40'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {getRankBadge(idx)}
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="text-sm font-extrabold text-white truncate">
                              {entry.firstName}
                            </span>
                            {isMe && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-400/20 border border-emerald-400/60 text-[10px] font-black uppercase text-emerald-200 shrink-0">
                                You
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <span className="text-base font-black text-emerald-300">
                            {entry.lifetimeCorrect}
                          </span>
                          <span className="ml-1 text-[10px] font-bold uppercase text-slate-400">
                            Correct
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
