import React from 'react';
import Link from 'next/link';
import BrandLogo from '@/components/BrandLogo';

export default function PublicFooter() {
  return (
    <footer className="bg-white text-neutral-600 py-12 text-center border-t border-neutral-200">
      <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between px-6 gap-4 text-xs mb-4">
        <div className="flex items-center space-x-3">
          <Link href="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="sm" variant="dark" />
          </Link>
          <span className="text-neutral-300 hidden sm:inline">|</span>
          <p>© 2026 HRX Tech Solutions. All rights reserved.</p>
        </div>
        <div className="space-x-4">
          <Link href="/" className="hover:text-neutral-950 transition-colors">Home</Link>
          <Link href="/about" className="hover:text-neutral-950 transition-colors">How it works</Link>
          <Link href="/support" className="hover:text-neutral-950 transition-colors">Support</Link>
        </div>
      </div>
      <p className="text-xs text-neutral-500">Enterprise-grade cheating-risk detection and assessment integrity.</p>
    </footer>
  );
}
