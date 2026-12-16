import React from 'react';
import Link from 'next/link';
import BrandLogo from '@/components/BrandLogo';

export default function PublicFooter() {
  return (
    <footer className="bg-[#EEF2FF] text-neutral-600 py-10 text-center border-t border-indigo-100">
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between px-6 gap-4 text-xs mb-3">
        <div className="flex items-center space-x-3">
          <Link href="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="sm" variant="dark" />
          </Link>
          <span className="text-cyan-200 hidden sm:inline">|</span>
          <p>&copy; {new Date().getFullYear()} HRX Tech Solutions. All rights reserved.</p>
        </div>
        <div className="space-x-5 font-semibold">
          <Link href="/" className="hover:text-[#4F46E5] transition-colors">Home</Link>
          <Link href="/about" className="hover:text-[#4F46E5] transition-colors">How it works</Link>
          <Link href="/support" className="hover:text-[#4F46E5] transition-colors">Support</Link>
        </div>
      </div>
      <p className="text-xs text-neutral-500">Enterprise-grade AI proctoring and instant ranked reporting.</p>
    </footer>
  );
}
