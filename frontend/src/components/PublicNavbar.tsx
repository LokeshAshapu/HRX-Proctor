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
    <header className="bg-white/80 backdrop-blur-md border-b border-neutral-200/70 sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 h-16 flex items-center justify-between">
        {/* Left: Brand Logo */}
        <div className="flex-1 flex items-center justify-start">
          <Link href="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="md" variant="dark" />
          </Link>
        </div>

        {/* Center: Main Navigation Links */}
        <nav className="hidden md:flex items-center justify-center space-x-8">
          <Link
            href="/about"
            className={
              activePage === 'about'
                ? 'text-neutral-950 font-semibold text-sm underline underline-offset-8 decoration-2 decoration-cyan-600'
                : 'text-neutral-600 font-medium hover:text-neutral-950 transition-colors text-sm'
            }
          >
            How it works
          </Link>
          <Link
            href="/support"
            className={
              activePage === 'support'
                ? 'text-neutral-950 font-semibold text-sm underline underline-offset-8 decoration-2 decoration-cyan-600'
                : 'text-neutral-600 font-medium hover:text-neutral-950 transition-colors text-sm'
            }
          >
            Support
          </Link>
        </nav>

        {/* Right: Login + Get Started Pill */}
        <div className="flex-1 flex items-center justify-end gap-4">
          <Link
            href="/login"
            className="text-sm font-semibold text-neutral-700 hover:text-neutral-950 transition-colors"
          >
            Login
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-bold transition-all shadow-xs"
          >
            <span>Get Started</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </header>
  );
}
