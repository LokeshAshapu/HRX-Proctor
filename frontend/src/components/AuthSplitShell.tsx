'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

interface AuthSplitShellProps {
  children: React.ReactNode;
  heroTitle?: string;
  heroSubtitleLine1?: string;
  heroSubtitleLine2?: string;
  imageSrc?: string;
}

export default function AuthSplitShell({
  children,
  heroTitle = 'HRXam',
  heroSubtitleLine1 = 'Welcome,',
  heroSubtitleLine2 = 'Glad to see you!',
  imageSrc = '/images/login-hero.jpg',
}: AuthSplitShellProps) {
  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-[#F8FAFC] via-[#EEF6FB]/70 to-[#E2E8F0] relative overflow-hidden flex items-center justify-center p-4 sm:p-8 font-sans">
      {/* Decorative editorial geometric rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full border-[36px] border-[#0F172A]/6"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 right-12 w-72 h-72 rounded-full border-[32px] border-[#0072B1]/10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 left-1/4 w-96 h-96 rounded-full border-[40px] border-[#059669]/8"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-10 -right-20 w-72 h-72 rounded-full border-[30px] border-[#0F172A]/6"
      />

      {/* Outer translucent frame */}
      <div className="relative z-10 w-full max-w-[940px] rounded-[28px] border border-white/90 p-2 sm:p-2.5 bg-white/70 backdrop-blur-xs shadow-xl shadow-slate-900/10">
        {/* Inner 2-column card */}
        <div className="grid grid-cols-1 md:grid-cols-12 rounded-[22px] overflow-hidden bg-white shadow-lg border border-slate-200">
          {/* Left Visual Panel */}
          <div className="md:col-span-6 relative min-h-[260px] md:min-h-[540px] bg-[#0F172A] flex flex-col justify-between p-8 sm:p-10 text-white overflow-hidden">
            <img
              src={imageSrc}
              alt="Candidate working on laptop"
              className="absolute inset-0 w-full h-full object-cover object-center opacity-85"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[#0F172A]/45 mix-blend-multiply"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/90 via-[#0F172A]/35 to-[#0072B1]/25"
            />

            <div className="relative z-10">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90 hover:text-white bg-white/15 hover:bg-white/25 backdrop-blur-xs px-3 py-1.5 rounded-full transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Home
              </Link>
            </div>

            <div className="relative z-10 mt-auto pt-12">
              <div className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                {heroTitle}
              </div>
              <p className="mt-3 text-xl sm:text-[26px] font-semibold leading-snug text-white/95">
                {heroSubtitleLine1}
                <br />
                {heroSubtitleLine2}
              </p>
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="md:col-span-6 bg-white p-8 sm:p-11 lg:p-12 flex flex-col justify-between min-h-[500px] md:min-h-[540px]">
            <div className="my-auto w-full max-w-sm mx-auto">{children}</div>

            <div className="pt-8 mt-6 flex items-center justify-center sm:justify-start gap-2.5">
              <span className="text-xs font-semibold text-[#0072B1]">Powered by</span>
              <img
                src="/images/hrx-tech-solutions-logo.png"
                alt="HRX Tech Solutions"
                className="h-9 w-auto object-contain"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
