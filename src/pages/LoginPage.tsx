import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, Eye, EyeOff, Moon, RefreshCw, Sun, Volume2, VolumeX } from 'lucide-react';
import { DitheredArtifactCanvas } from '../components/DitheredArtifactCanvas';
import { KryonLogoMark } from '../components/Primitives';
import { useKryon } from '../context/KryonContext';
import { kryonAudio } from '../utils/kryonAudio';
import type { AuthSession } from '../types/kryon';

export const LoginPage: React.FC = () => {
  const {
    handleLogin,
    theme,
    setTheme,
    soundEnabled,
    handleToggleSound,
    filterMode,
    setFilterMode,
    autoRotateFilter,
    setAutoRotateFilter,
    reducedMotion,
    api,
  } = useKryon();

  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const switchMode = (next: 'signin' | 'register') => {
    kryonAudio.playClick();
    setMode(next);
    setError('');
    setPassword('');
    setConfirmPassword('');
    setShowPass(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const normUser = email.trim();

    if (mode === 'register') {
      if (!fullName.trim()) {
        setError('Full name is required.');
        return;
      }
      if (!normUser) {
        setError('Operator email or username is required.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        const res = await api.auth.register({
          fullName: fullName.trim(),
          username: normUser,
          password,
        });
        handleLogin(res.data as AuthSession);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Account creation failed.');
        kryonAudio.playAlert();
        setLoading(false);
      }
      return;
    }

    if (!normUser || !password) {
      setError('Operator email/username and password are required.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.request<AuthSession>('POST', '/api/v1/auth/login', {
        email: normUser,
        username: normUser,
        password,
      });
      handleLogin(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
      kryonAudio.playAlert();
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 relative overflow-hidden"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
    >
      <div
        className="lg:col-span-7 flex flex-col justify-between gap-6 lg:gap-8 p-6 sm:p-10 lg:p-12 border-b lg:border-b-0 lg:border-r relative"
        style={{ borderColor: 'var(--hairline-strong)' }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <KryonLogoMark className="h-12 w-12" />
            <span
              className="font-mono-tech text-[12px] uppercase tracking-[0.16em]"
              style={{ color: 'var(--ink-secondary)' }}
            >
              SILICON PROCUREMENT COMMAND
            </span>
          </div>
        </div>

        <div className="flex-1 flex flex-col justify-center gap-4 sm:gap-6 lg:gap-8">
          <h1 className="font-editorial font-semibold tracking-[-0.025em] text-5xl sm:text-6xl lg:text-7xl xl:text-[84px] leading-none">
            <span style={{ color: 'var(--ink-primary)' }}>KRY</span>
            <span style={{ color: 'var(--crimson-primary)' }}>ON</span>
          </h1>

          <div className="w-full">
            <DitheredArtifactCanvas
              modelId="rtx5090"
              modelList={[{ id: 'rtx5090', label: 'RTX 5090' }]}
              filterMode={filterMode}
              autoRotateFilter={autoRotateFilter}
              onToggleAutoFilter={() => setAutoRotateFilter((a) => !a)}
              onSelectFilter={setFilterMode}
              reducedMotion={reducedMotion}
              canvasHeightClass="h-[240px] sm:h-[360px] lg:h-[460px] xl:h-[520px]"
              showToolbar={true}
            />
          </div>
        </div>

        <p className="text-[15px] max-w-2xl" style={{ color: 'var(--ink-secondary)' }}>
          Stop losing production days to silicon shortages. Track every wafer, GPU, and delayed freight lane—and approve POs with built-in CapEx guardrails before a bottleneck hits assembly.
        </p>
      </div>

      <div
        className="lg:col-span-5 flex flex-col justify-between px-5 py-8 sm:px-14 relative z-10"
        style={{ color: 'var(--ink-primary)' }}
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={handleToggleSound}
            className="p-2 border hover:border-[var(--crimson-signal)] cursor-pointer"
            style={{
              borderColor: 'var(--hairline-strong)',
              color: soundEnabled ? 'var(--ink-primary)' : 'var(--ink-muted)',
              backgroundColor: 'var(--bg-surface)',
            }}
            aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <button
            type="button"
            onClick={() => {
              kryonAudio.playClick();
              setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
            }}
            className="px-3.5 py-2 border font-mono-tech text-[12px] uppercase tracking-wider flex items-center gap-2 hover:border-[var(--crimson-signal)] cursor-pointer"
            style={{
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink-primary)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            <span>{theme === 'dark' ? 'Parchment Print' : 'Obsidian Dark'}</span>
          </button>
        </div>

        <div className="w-full max-w-md mx-auto my-8">
          <div className="mb-7">
            <span
              className="font-mono-tech text-[12px] uppercase tracking-[0.16em] block mb-2"
              style={{ color: 'var(--crimson-signal)' }}
            >
              {mode === 'signin' ? 'OPERATOR ACCESS' : 'NEW OPERATOR REGISTRATION'}
            </span>
            <h2 className="font-editorial text-4xl font-semibold tracking-tight" style={{ color: 'var(--ink-primary)' }}>
              {mode === 'signin' ? 'Sign in to Kryon' : 'Create your Kryon account'}
            </h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="kryon-register-name"
                  className="block font-mono-tech text-[12px] uppercase tracking-[0.12em] mb-2"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  Full Name
                </label>
                <input
                  id="kryon-register-name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Elena Rostova"
                  className="w-full px-4 py-3 text-[15px] font-mono-tech border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--hairline-strong)',
                    color: 'var(--ink-primary)',
                  }}
                />
              </div>
            )}

            <div>
              <label
                htmlFor="kryon-login-email"
                className="block font-mono-tech text-[12px] uppercase tracking-[0.12em] mb-2"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Operator Email / Username
              </label>
              <input
                id="kryon-login-email"
                type="text"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.sys"
                className="w-full px-4 py-3 text-[15px] font-mono-tech border outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink-primary)',
                }}
              />
            </div>

            <div>
              <label
                htmlFor="kryon-login-password"
                className="block font-mono-tech text-[12px] uppercase tracking-[0.12em] mb-2"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="kryon-login-password"
                  type={showPass ? 'text' : 'password'}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signin' ? '••••••••••••' : 'Minimum 8 characters'}
                  className="w-full px-4 py-3 pr-12 text-[15px] font-mono-tech border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--hairline-strong)',
                    color: 'var(--ink-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 opacity-80 hover:opacity-100 cursor-pointer"
                  style={{ color: 'var(--ink-primary)' }}
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="kryon-register-confirm"
                  className="block font-mono-tech text-[12px] uppercase tracking-[0.12em] mb-2"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  Confirm Password
                </label>
                <input
                  id="kryon-register-confirm"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-4 py-3 text-[15px] font-mono-tech border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--hairline-strong)',
                    color: 'var(--ink-primary)',
                  }}
                />
              </div>
            )}

            {error && (
              <div
                className="p-3.5 text-[13px] border flex items-center gap-2.5"
                style={{
                  borderColor: 'var(--crimson-signal)',
                  backgroundColor: 'rgba(220,30,38,0.08)',
                  color: 'var(--crimson-signal)',
                }}
              >
                <AlertTriangle size={16} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-5 font-mono-tech text-[13px] uppercase tracking-[0.16em] text-[#F2EFE9] flex items-center justify-center gap-2.5 cursor-pointer"
              style={{ backgroundColor: 'var(--crimson-primary)' }}
            >
              {loading ? (
                <>
                  <RefreshCw size={15} className="animate-spin" />{' '}
                  {mode === 'signin' ? 'SIGNING IN...' : 'CREATING ACCOUNT...'}
                </>
              ) : (
                <>
                  {mode === 'signin' ? 'SIGN IN' : 'CREATE ACCOUNT'} <ArrowRight size={15} />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 text-center text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
            {mode === 'signin' ? (
              <>
                New operator?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-mono-tech text-[12px] uppercase tracking-[0.06em] underline cursor-pointer hover:opacity-80"
                  style={{ color: 'var(--crimson-signal)' }}
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-mono-tech text-[12px] uppercase tracking-[0.06em] underline cursor-pointer hover:opacity-80"
                  style={{ color: 'var(--crimson-signal)' }}
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
        <div className="font-mono-tech text-[12px] text-center" style={{ color: 'var(--ink-muted)' }}>
          Encrypted session · Real-time ML procurement engine · Audit-ready PO ledger
        </div>
      </div>
    </div>
  );
};
