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
    <header className="bg-[#ECFAFE]/90 backdrop-blur-md border-b border-cyan-100 sticky top-0 z-40">
      <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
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
                ? 'text-[#00AEDB] font-bold text-xs underline underline-offset-8 decoration-2 decoration-[#00AEDB]'
                : 'text-neutral-600 font-semibold hover:text-[#00AEDB] transition-colors text-xs'
            }
          >
            How it works
          </Link>
          <Link
            href="/support"
            className={
              activePage === 'support'
                ? 'text-[#00AEDB] font-bold text-xs underline underline-offset-8 decoration-2 decoration-[#00AEDB]'
                : 'text-neutral-600 font-semibold hover:text-[#00AEDB] transition-colors text-xs'
            }
          >
            Support
          </Link>
        </nav>

        <div className="flex-1 flex items-center justify-end gap-4">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#00AEDB] hover:bg-[#0093B8] text-white text-xs font-bold transition-colors shadow-xs"
          >
            <span>Login</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </header>
  );
}
