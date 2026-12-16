'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import AuthSplitShell from '@/components/AuthSplitShell';
import { Eye, EyeOff, CheckCircle2, AlertCircle } from 'lucide-react';
import api from '@/lib/api';

// Comprehensive Emoji Regex matching pictographic symbols, emojis, flags, symbols, and surrogate pairs
const EMOJI_REGEX = /[\uFE00-\uFE0F\u200D\u20E3]|\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]/u;
const EMOJI_GLOBAL_REGEX = /[\uFE00-\uFE0F\u200D\u20E3]|\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]/gu;

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState(() => searchParams.get('email') || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const isTicket = searchParams.get('ticketSubmitted') === 'true';
      if (!isTicket) {
        const token = localStorage.getItem('token');
        if (!token) {
          localStorage.removeItem('user');
        }
      }
    }
  }, [searchParams]);

  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value;
    if (EMOJI_REGEX.test(rawVal)) {
      setEmailError('Emojis are not accepted in the email address.');
      setTimeout(() => setEmailError(''), 3500);
    } else if (emailError) {
      setEmailError('');
    }
    const cleanVal = rawVal.replace(EMOJI_GLOBAL_REGEX, '').replace(/\s+/g, '');
    setEmail(cleanVal);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const normalized = email.trim().toLowerCase();

    if (EMOJI_REGEX.test(normalized)) {
      setError('Email address cannot contain emojis.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);

    try {
      const res = await api.post('/auth/login', {
        email: normalized,
        password: password.trim(),
      });
      const { token, user } = res.data;

      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));

      if (user.role === 'CANDIDATE') {
        router.push('/candidate/dashboard');
      } else {
        router.push('/admin/monitoring');
      }
    } catch (err: unknown) {
      const axiosErr = err as {
        code?: string;
        message?: string;
        response?: { status?: number; data?: { message?: string } };
      };
      const serverMsg = axiosErr.response?.data?.message;
      if (serverMsg) {
        setError(serverMsg);
      } else if (axiosErr.code === 'ECONNABORTED' || axiosErr.message?.includes('timeout')) {
        setError('Connection timed out. The server is warming up, please click Login again.');
      } else if (!axiosErr.response) {
        setError('Authentication service is unreachable. Please verify your network connection and try again.');
      } else {
        setError('Invalid credentials. Please verify your email and password.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitShell>
      <div className="mb-7">
        <h1 className="text-2xl font-bold text-neutral-950 tracking-tight">
          Login
        </h1>
        <p className="mt-1.5 text-xs sm:text-sm text-neutral-500 leading-relaxed">
          Sign in with your HRXam account Ã¢â‚¬â€ you will be routed to your role workspace automatically.
        </p>
      </div>

      {searchParams.get('ticketSubmitted') === 'true' && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-3 rounded-lg text-xs font-medium mb-5 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-emerald-900">Support Inquiry Received</p>
            <p className="text-emerald-700 mt-0.5">
              Our support desk has received your request. Updates will be sent to your email.
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleLogin} className="space-y-4" autoComplete="off">
        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2.5 rounded-lg text-xs font-medium">
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="login-email" className="block text-xs font-semibold text-neutral-800">
            Email Address
          </label>
          <input
            id="login-email"
            type="email"
            required
            value={email}
            onChange={handleEmailChange}
            autoComplete="off"
            placeholder="yourmail@gmail.com"
            suppressHydrationWarning
            className={`block w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:ring-2 transition-all ${
              emailError
                ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                : 'border-neutral-200 focus:border-[#00AEDB] focus:ring-[#00AEDB]/20'
            }`}
          />
          {emailError && (
            <p className="text-xs text-rose-600 font-medium flex items-center pt-0.5">
              <AlertCircle className="w-3.5 h-3.5 mr-1 shrink-0" />
              {emailError}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="login-password" className="block text-xs font-semibold text-neutral-800">
            Password
          </label>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="Enter Password"
              suppressHydrationWarning
              className="block w-full pl-3.5 pr-10 py-2.5 text-sm border border-neutral-200 rounded-lg bg-white text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:border-[#00AEDB] focus:ring-[#00AEDB]/20 transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              suppressHydrationWarning
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-neutral-400 hover:text-neutral-700 focus:outline-none"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <div className="flex justify-end pt-0.5">
            <Link
              href="/support"
              className="text-xs font-medium text-[#00AEDB] hover:text-[#0093B8] transition-colors"
            >
              Forgot Password?
            </Link>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          suppressHydrationWarning
          className="w-full py-2.5 px-4 rounded-lg bg-[#00AEDB] hover:bg-[#0093B8] text-white text-sm font-semibold shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#00AEDB] transition-colors disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
        >
          {loading ? 'Signing in...' : 'Login'}
        </button>

        <div className="pt-3 text-center">
          <p className="text-[11px] text-neutral-500">
            Accounts are role-protected. Candidate credentials are emailed by your administrator.
          </p>
        </div>
      </form>
    </AuthSplitShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#ECFAFE] flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-[#00AEDB] border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
