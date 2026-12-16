'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';

interface PublicNavbarProps {
  activePage?: 'home' | 'about' | 'support';
}

export default function PublicNavbar({ activePage = 'home' }: PublicNavbarProps) {
  return (
    <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 sticky top-0 z-40">
      <div className="max-w-6xl mx-auto px-6 h-20 flex items-center justify-between">
        <div className="flex-1 flex items-center justify-start">
          <Link href="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="md" variant="dark" />
          </Link>
        </div>

        <nav className="hidden md:flex items-center justify-center space-x-8">
          <Link
            href="/about"
            className={
              activePage === 'about'
                ? 'text-[#0072B1] font-bold text-xs underline underline-offset-8 decoration-2 decoration-[#0072B1]'
                : 'text-slate-600 font-semibold hover:text-[#0072B1] transition-colors text-xs'
            }
          >
            How it works
          </Link>
          <Link
            href="/support"
            className={
              activePage === 'support'
                ? 'text-[#0072B1] font-bold text-xs underline underline-offset-8 decoration-2 decoration-[#0072B1]'
                : 'text-slate-600 font-semibold hover:text-[#0072B1] transition-colors text-xs'
            }
          >
            Support
          </Link>
        </nav>

        <div className="flex-1 flex items-center justify-end gap-4">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0F172A] hover:bg-[#0072B1] text-white text-xs font-bold transition-colors shadow-xs"
          >
            <span>Login</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </header>
  );
}
