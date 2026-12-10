import { useState } from 'react';
import { useAura } from '../context/AuraContext';
import { openLegalDocument } from './LegalDocumentModal';

interface AuthCardProps {
  title?: string;
  subtitle?: string;
  compact?: boolean;
  onSuccess?: () => void;
}

export function AuthCard({
  title = 'Sign in to Aura',
  subtitle = 'Use your Google account or sign in with email and password.',
  compact = false,
  onSuccess,
}: AuthCardProps) {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, sendPasswordReset, showToast } =
    useAura();

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleGoogle = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await signInWithGoogle();
      onSuccess?.();
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!email.trim()) {
      setFeedback({ ok: false, text: 'Please enter your email address.' });
      return;
    }

    setBusy(true);
    try {
      if (mode === 'reset') {
        const res = await sendPasswordReset(email);
        setFeedback({ ok: res.ok, text: res.message });
        if (res.ok) showToast('Password reset link sent');
        return;
      }

      if (password.length < 6) {
        setFeedback({ ok: false, text: 'Password must be at least 6 characters.' });
        return;
      }

      if (mode === 'signin') {
        const res = await signInWithEmail(email, password);
        if (!res.ok) {
          setFeedback({ ok: false, text: res.message || 'Sign-in failed.' });
        } else {
          onSuccess?.();
        }
      } else {
        if (!displayName.trim()) {
          setFeedback({ ok: false, text: 'Please enter your name to create an account.' });
          return;
        }
        if (!acceptedTerms) {
          setFeedback({
            ok: false,
            text: 'Please accept the Terms of Service and Privacy Policy to register.',
          });
          return;
        }
        const res = await signUpWithEmail(displayName, email, password);
        if (!res.ok) {
          setFeedback({ ok: false, text: res.message || 'Account creation failed.' });
        } else {
          onSuccess?.();
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`w-full rounded-lg border border-line bg-surface flex flex-col gap-gutter-md ${
        compact ? 'p-gutter-lg' : 'p-gutter-xl'
      }`}
    >
      <div className="flex items-center gap-gutter-md">
        <img
          src="/assets/aistudio/Aura_Collections_Gold_Monogram_Logo_a081be99.png"
          alt="Aura Collections"
          className="w-12 h-12 rounded-full object-cover ring-1 ring-line bg-inverse shrink-0"
        />
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <h2 className="font-headline text-headline-md text-ink">{title}</h2>
          <p className="text-body-sm text-ink-2">{subtitle}</p>
        </div>
      </div>

      {/* Primary Google Sign-In */}
      <button
        type="button"
        disabled={busy}
        onClick={handleGoogle}
        className="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-surface text-ink border border-line px-gutter-lg py-gutter-sm font-label text-label-md hover:border-primary hover:bg-surface-2 disabled:opacity-50 transition-colors cursor-pointer"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.72-2.46 1.15-4.22 1.15-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.05 21.2 7.21 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.02 14c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.14H1.01C.37 7.42 0 8.86 0 11.64c0 2.78.37 4.22 1.01 5.5L5.02 14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.8 1.01 6.86l4.01 3.14C6 6.94 8.75 4.75 12 4.75Z"
          />
        </svg>
        <span>Continue with Google</span>
      </button>

      <div className="flex items-center gap-gutter-sm">
        <div className="h-px bg-line flex-1" />
        <span className="font-label text-label-sm text-ink-2 uppercase tracking-wider">or</span>
        <div className="h-px bg-line flex-1" />
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-2 gap-gutter-xs rounded-full bg-surface-2 p-1 border border-line">
        <button
          type="button"
          onClick={() => {
            setMode('signin');
            setFeedback(null);
          }}
          className={`rounded-full py-gutter-xs font-label text-label-md transition-colors cursor-pointer ${
            mode === 'signin'
              ? 'bg-primary text-on-primary'
              : 'text-ink-2 hover:text-ink'
          }`}
        >
          Email Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setFeedback(null);
          }}
          className={`rounded-full py-gutter-xs font-label text-label-md transition-colors cursor-pointer ${
            mode === 'signup'
              ? 'bg-primary text-on-primary'
              : 'text-ink-2 hover:text-ink'
          }`}
        >
          Create Account
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-sm">
        {mode === 'signup' && (
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-ink">Full Name</span>
            <input
              type="text"
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your full name"
              className="w-full rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface"
              required
            />
          </label>
        )}

        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-ink">Email Address</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface"
            required
          />
        </label>

        {mode !== 'reset' && (
          <label className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-ink">Password</span>
              {mode === 'signin' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setFeedback(null);
                  }}
                  className="font-label text-label-sm text-primary hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative flex items-center">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-md bg-surface-2 border border-line pl-gutter-md pr-10 py-gutter-sm text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface"
                required
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 text-ink-2 hover:text-ink cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </label>
        )}

        {mode === 'signup' && (
          <div className="flex items-start gap-gutter-sm pt-0.5">
            <input
              id="auth-accept-legal"
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              required
              className="mt-1 h-4 w-4 rounded border-line text-primary focus:ring-primary cursor-pointer shrink-0"
            />
            <label
              htmlFor="auth-accept-legal"
              className="text-body-sm text-ink-2 leading-snug cursor-pointer"
            >
              I agree to Aura Collections&apos;{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openLegalDocument('terms');
                }}
                className="font-label text-primary hover:underline cursor-pointer"
              >
                Terms of Service
              </button>{' '}
              and{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openLegalDocument('privacy');
                }}
                className="font-label text-primary hover:underline cursor-pointer"
              >
                Privacy Policy
              </button>
              .
            </label>
          </div>
        )}

        {feedback && (
          <p
            role="alert"
            className={`rounded-md px-gutter-md py-gutter-xs text-body-sm ${
              feedback.ok
                ? 'bg-primary-soft text-primary'
                : 'bg-danger/10 text-danger'
            }`}
          >
            {feedback.text}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-1 w-full rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-sm font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          {busy
            ? 'Please wait...'
            : mode === 'signin'
              ? 'Sign In with Email'
              : mode === 'signup'
                ? 'Create Aura Account'
                : 'Send Reset Link'}
        </button>

        {mode === 'reset' && (
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setFeedback(null);
            }}
            className="self-center font-label text-label-sm text-ink-2 hover:text-ink underline cursor-pointer"
          >
            Back to Email Sign In
          </button>
        )}
      </form>

      <p className="text-center text-body-sm text-ink-2">
        By continuing, you acknowledge our{' '}
        <button
          type="button"
          onClick={() => openLegalDocument('terms')}
          className="text-primary hover:underline cursor-pointer"
        >
          Terms of Service
        </button>{' '}
        and{' '}
        <button
          type="button"
          onClick={() => openLegalDocument('privacy')}
          className="text-primary hover:underline cursor-pointer"
        >
          Privacy Policy
        </button>
        .
      </p>
    </div>
  );
}
