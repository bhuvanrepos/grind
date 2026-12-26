import React from 'react';
import { motion } from 'framer-motion';
import { LogOut, ShieldAlert } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { isFirebaseConfigured } from '../../lib/firebase';
import { MagneticButton } from '../ui/MagneticButton';
import { TiltCard } from '../ui/TiltCard';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const {
    sandboxMode,
    authLoading,
    user,
    whitelistStatus,
    signInWithGoogle,
    signOutUser,
  } = useApp();

  if (sandboxMode || !isFirebaseConfigured) {
    return <>{children}</>;
  }

  if (authLoading || (user && !whitelistStatus.checked)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#07090F] gap-4">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
          className="w-12 h-12 rounded-full border-2 border-accent-cyan/25 border-t-accent-cyan"
        />
        <p className="text-xs font-mono uppercase tracking-[0.25em] text-slate-400">
          Verifying Obsidian Clearance...
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-4 bg-[#07090F]">
        <TiltCard className="max-w-md w-full p-8 text-center">
          <div className="w-20 h-20 mx-auto mb-5 rounded-full overflow-hidden border-2 border-amber-400/60 shadow-[0_0_30px_rgba(245,158,11,0.38)] bg-[#07090F]">
            <img
              src="/images/logo.png"
              alt="G.R.I.N.D"
              className="w-full h-full object-cover scale-[1.12]"
            />
          </div>
          <h1 className="font-montega text-3xl font-bold tracking-[0.16em] text-amber-200">
            G.R.I.N.D
          </h1>
          <p className="font-elegant italic text-base text-slate-200 mt-1">
            Guided Routine, Intelligence &amp; Next-Day Diagnostics
          </p>
          <p className="text-xs text-slate-400 mt-3 mb-6 leading-relaxed">
            Personal 24-hour productivity &amp; accountability operating system. Restricted to 7 authorized accounts.
          </p>

          <MagneticButton
            variant="ghost"
            className="w-full py-3.5 rounded-full bg-white text-slate-900 hover:bg-slate-100 border-white/80 shadow-[0_8px_28px_rgba(255,255,255,0.16)] font-semibold"
            onClick={() => void signInWithGoogle()}
          >
            <svg
              aria-hidden="true"
              className="w-5 h-5 shrink-0"
              viewBox="0 0 24 24"
            >
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span className="text-slate-900 font-bold">Sign In with Google</span>
          </MagneticButton>

          <div className="mt-5 pt-4 border-t border-white/10 text-[11px] text-slate-500 font-mono">
            STRICT 7-ACCOUNT WHITELIST • SHARED ADMIN WORKSPACE
          </div>
        </TiltCard>
      </div>
    );
  }

  if (!whitelistStatus.allowed) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-4 bg-[#07090F]">
        <TiltCard
          glowColor="rgba(239, 68, 68, 0.18)"
          className="max-w-md w-full p-8 text-center border-accent-crimson/35"
        >
          <div className="w-14 h-14 mx-auto mb-5 rounded-2xl bg-accent-crimson/15 border border-accent-crimson/40 flex items-center justify-center shadow-glow-crimson">
            <ShieldAlert className="w-7 h-7 text-accent-crimson" />
          </div>
          <h1 className="text-2xl font-bold text-white">Access Restricted</h1>
          <p className="text-sm text-slate-300 mt-2 leading-relaxed">
            The account <span className="font-mono text-accent-crimson">{user.email}</span> is not on the 7-account Obsidian whitelist.
          </p>
          <p className="text-xs text-slate-500 mt-3 mb-6">
            Contact the workspace administrator to authorize this Gmail account.
          </p>
          <MagneticButton
            variant="ghost"
            className="w-full rounded-full"
            onClick={() => void signOutUser()}
          >
            <LogOut className="w-4 h-4" />
            Sign Out &amp; Switch Account
          </MagneticButton>
        </TiltCard>
      </div>
    );
  }

  return <>{children}</>;
}
