'use client';

import React from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  UserCheck,
  MonitorPlay,
  ArrowRight,
  Mic,
  Smartphone,
  Award,
  Sparkles,
} from 'lucide-react';
import { getBaseURL } from '@/lib/api';
import PublicNavbar from '@/components/PublicNavbar';
import PublicFooter from '@/components/PublicFooter';
import FlyhiiBranding from '@/components/FlyhiiBranding';

export default function LandingPage() {
  React.useEffect(() => {
    try {
      fetch(`${getBaseURL()}/health`, { method: 'GET' }).catch(() => {});
    } catch {}
  }, []);

  return (
    <div className="min-h-screen flex flex-col font-sans bg-white text-neutral-950">
      <PublicNavbar activePage="home" />

      {/* Editorial Ascora-Inspired Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#e8edf5] via-[#f4f1ea] to-[#ffffff] pt-14 pb-20 px-6">
        {/* Soft atmospheric horizon glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-24 mx-auto h-[420px] max-w-4xl rounded-full bg-gradient-to-tr from-amber-200/35 via-white/60 to-cyan-200/35 blur-3xl"
        />

        <div className="relative z-10 max-w-6xl mx-auto">
          {/* Top Floating Trust Badges Row */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-10 text-xs text-neutral-700">
            <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-white/75 backdrop-blur-md border border-white shadow-xs">
              <Award className="w-4 h-4 text-neutral-950" />
              <span className="font-semibold">HRX Tech Solutions • Official Assessment Portal</span>
            </div>

            <div className="inline-flex items-center gap-3 px-4 py-1.5 rounded-full bg-white/75 backdrop-blur-md border border-white shadow-xs">
              <span className="font-bold text-neutral-950">99.9% Integrity</span>
              <span className="text-neutral-400">|</span>
              <span className="text-neutral-600">AI + Human Review</span>
            </div>
          </div>

          {/* Centered Editorial Display Headline */}
          <div className="text-center max-w-3xl mx-auto">
            <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-neutral-600 mb-4">
              — PROCTORED BY HRX TECH SOLUTIONS —
            </p>
            <h1
              className="text-5xl sm:text-6xl md:text-7xl font-normal tracking-tight text-neutral-950 leading-[1.02] mb-6"
              style={{ fontFamily: 'var(--font-serif-display), Georgia, serif' }}
            >
              A Smarter Way <br />
              to <span className="italic text-cyan-700">Assess</span>
            </h1>
            <p className="text-base sm:text-lg text-neutral-600 max-w-xl mx-auto leading-relaxed mb-8">
              Fullscreen AI proctoring, real-time device &amp; voice sensing, and admin-verified results built for modern high-stakes examinations.
            </p>

            {/* Primary & Secondary Pill CTAs */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 mb-14">
              <Link
                href="/login"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-bold shadow-lg shadow-neutral-950/15 transition-all"
              >
                <span>Candidate Sign In</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/about"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-white/85 hover:bg-white text-neutral-900 border border-neutral-300/80 text-sm font-semibold backdrop-blur-md transition-all"
              >
                <Sparkles className="w-4 h-4 text-cyan-600" />
                <span>How It Works</span>
              </Link>
            </div>
          </div>

          {/* Glassmorphic Portal Cards Showcase */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            <Link
              href="/about"
              className="group relative rounded-3xl bg-white/65 hover:bg-white/90 backdrop-blur-xl border border-white shadow-lg shadow-neutral-900/5 p-7 transition-all duration-300 hover:-translate-y-1 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-5">
                  <span className="text-[11px] font-bold uppercase tracking-widest text-neutral-500">
                    01 • Vision
                  </span>
                  <div className="w-10 h-10 rounded-2xl bg-neutral-950 text-white flex items-center justify-center">
                    <Smartphone className="w-5 h-5" />
                  </div>
                </div>
                <h3
                  className="text-2xl text-neutral-950 mb-2"
                  style={{ fontFamily: 'var(--font-serif-display), Georgia, serif' }}
                >
                  Device &amp; Face Sensing
                </h3>
                <p className="text-xs text-neutral-600 leading-relaxed">
                  Detects mobile phones, secondary screens, and multiple faces with instant snapshot capture.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-neutral-200/70 flex items-center justify-between text-xs font-bold text-neutral-950">
                <span>Explore AI Vision</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            <Link
              href="/login"
              className="group relative rounded-3xl bg-neutral-950 text-white border border-neutral-800 shadow-xl shadow-neutral-950/15 p-7 transition-all duration-300 hover:-translate-y-1 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-5">
                  <span className="text-[11px] font-bold uppercase tracking-widest text-cyan-400">
                    02 • Audio &amp; Focus
                  </span>
                  <div className="w-10 h-10 rounded-2xl bg-cyan-600 text-white flex items-center justify-center">
                    <Mic className="w-5 h-5" />
                  </div>
                </div>
                <h3
                  className="text-2xl text-white mb-2"
                  style={{ fontFamily: 'var(--font-serif-display), Georgia, serif' }}
                >
                  Continuous Voice Guard
                </h3>
                <p className="text-xs text-neutral-300 leading-relaxed">
                  Monitors external voices, fullscreen locks, and tab switches transparently without disrupting valid test-takers.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-white/15 flex items-center justify-between text-xs font-bold text-cyan-400">
                <span>Start Assessment</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            <Link
              href="/support"
              className="group relative rounded-3xl bg-white/65 hover:bg-white/90 backdrop-blur-xl border border-white shadow-lg shadow-neutral-900/5 p-7 transition-all duration-300 hover:-translate-y-1 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-5">
                  <span className="text-[11px] font-bold uppercase tracking-widest text-neutral-500">
                    03 • Governance
                  </span>
                  <div className="w-10 h-10 rounded-2xl bg-neutral-950 text-white flex items-center justify-center">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                </div>
                <h3
                  className="text-2xl text-neutral-950 mb-2"
                  style={{ fontFamily: 'var(--font-serif-display), Georgia, serif' }}
                >
                  Verified Results
                </h3>
                <p className="text-xs text-neutral-600 leading-relaxed">
                  Results are released only after administrator evaluation, with automated email updates at every step.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-neutral-200/70 flex items-center justify-between text-xs font-bold text-neutral-950">
                <span>Support &amp; Help Desk</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          </div>

          {/* Bottom Metrics Strip */}
          <div className="mt-14 pt-8 border-t border-neutral-300/60 flex flex-wrap items-center justify-between gap-6">
            <div className="flex items-center gap-8">
              <div>
                <p className="text-2xl font-extrabold text-neutral-950">100%</p>
                <p className="text-[11px] font-medium text-neutral-600">Admin-Verified Results</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-neutral-950">24/7</p>
                <p className="text-[11px] font-medium text-neutral-600">AI + Audio Telemetry</p>
              </div>
            </div>

            <FlyhiiBranding variant="dark" size="sm" showLabel />

            <div className="flex items-center gap-8">
              <div>
                <p className="text-2xl font-extrabold text-neutral-950">16-Char</p>
                <p className="text-[11px] font-medium text-neutral-600">Auto-Strong Passwords</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-neutral-950">Instant</p>
                <p className="text-[11px] font-medium text-neutral-600">Email Notifications</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
