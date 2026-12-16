'use client';

import React from 'react';

interface BrandLogoProps {
  className?: string;
  iconBoxClassName?: string;
  iconClassName?: string;
  textClassName?: string;
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
}

export default function BrandLogo({
  className = '',
  variant = 'dark',
  size = 'md',
}: BrandLogoProps) {
  const heightClass = {
    sm: 'h-10',
    md: 'h-12 sm:h-14',
    lg: 'h-16',
  }[size];

  const isLight = variant === 'light';

  return (
    <div
      className={`inline-flex items-center shrink-0 ${
        isLight ? 'bg-white px-3 py-1.5 rounded-xl shadow-xs' : ''
      } ${className}`}
    >
      <img
        src="/images/hrxam-logo.png"
        alt="HRXam — Online exam portal by HRX Tech Solutions"
        className={`${heightClass} w-auto object-contain`}
      />
    </div>
  );
}
