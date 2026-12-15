'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Users,
  UserCheck,
  FileText,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  LifeBuoy,
  Menu,
  X,
  LogOut,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import FlyhiiBranding from '@/components/FlyhiiBranding';
import api from '@/lib/api';

const NAV_ITEMS = [
  { href: '/admin/monitoring', label: 'Exam Candidates', icon: Users, matchPrefix: '/admin/monitoring' },
  { href: '/admin/candidates?filter=pending', label: 'Candidate Approvals', icon: UserCheck, matchPrefix: '/admin/candidates', badgeKey: 'pending' as const },
  { href: '/admin/exams', label: 'Exam Management', icon: FileText, matchPrefix: '/admin/exams' },
  { href: '/admin/violations', label: 'Violation Queue', icon: AlertTriangle, matchPrefix: '/admin/violations' },
  { href: '/admin/results', label: 'Results', icon: BarChart3, matchPrefix: '/admin/results' },
  { href: '/admin/reports', label: 'Integrity Reports', icon: CheckCircle2, matchPrefix: '/admin/reports' },
  { href: '/admin/helpdesk', label: 'Help Desk', icon: LifeBuoy, matchPrefix: '/admin/helpdesk', badgeKey: 'tickets' as const },
];

export default function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [openTicketsCount, setOpenTicketsCount] = useState(0);
  const [adminProfile, setAdminProfile] = useState<{ name?: string; email?: string } | null>(null);

  useEffect(() => {
    try {
      const u = localStorage.getItem('user');
      if (u) setAdminProfile(JSON.parse(u));
    } catch {}
  }, []);

  const handleSignOut = async () => {
    try {
      await api.post('/auth/logout').catch(() => {});
    } finally {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      router.replace('/login?role=admin');
    }
  };

  const initials = adminProfile?.name
    ? adminProfile.name.trim().split(/\s+/).length > 1
      ? (
          adminProfile.name.trim().split(/\s+/)[0][0] +
          adminProfile.name.trim().split(/\s+/)[1][0]
        ).toUpperCase()
      : adminProfile.name.substring(0, 2).toUpperCase()
    : 'AD';

  useEffect(() => {
    setMobileOpen(false);
    let active = true;
    Promise.all([
      api.get('/admin/candidates?status=PENDING&countOnly=true').catch(() => null),
      api.get('/admin/support?statsOnly=true').catch(() => null),
    ]).then(([candRes, supportRes]) => {
      if (!active) return;
      if (candRes?.data?.count !== undefined) {
        setPendingApprovalsCount(Number(candRes.data.count) || 0);
      }
      if (supportRes?.data?.stats?.open !== undefined) {
        setOpenTicketsCount(Number(supportRes.data.stats.open) || 0);
      }
    });
    return () => {
      active = false;
    };
  }, [pathname]);

  const sidebarContent = (
    <>
      <div className="p-5 border-b border-white/10 shrink-0 space-y-3 flex items-center justify-between md:block">
        <div className="space-y-3 flex-1">
          <Link href="/admin/monitoring" className="hover:opacity-95 transition-opacity block">
            <BrandLogo size="md" variant="light" />
          </Link>
          <FlyhiiBranding variant="light" size="sm" className="w-full justify-center" />
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="md:hidden p-2 rounded-lg text-neutral-300 hover:text-white hover:bg-white/10"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="p-4 space-y-1.5 flex-1 overflow-y-auto" aria-label="Admin Navigation">
        <p className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-3 px-3">
          Operations
        </p>

        {NAV_ITEMS.map((item) => {
          const isActive = pathname?.startsWith(item.matchPrefix);
          const Icon = item.icon;
          const badgeCount =
            item.badgeKey === 'pending'
              ? pendingApprovalsCount
              : item.badgeKey === 'tickets'
              ? openTicketsCount
              : 0;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`px-4 py-3 rounded-xl transition-all flex items-center justify-between ${
                isActive
                  ? 'bg-white text-neutral-950 font-bold shadow-sm'
                  : 'text-neutral-200 hover:text-white hover:bg-white/10 font-medium'
              }`}
            >
              <div className="flex items-center min-w-0">
                <Icon
                  className={`w-5 h-5 mr-3 shrink-0 ${
                    isActive ? 'text-cyan-600' : 'text-neutral-300'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </div>
              {badgeCount > 0 && (
                <span className="bg-cyan-600 text-white text-[11px] font-bold px-2 py-0.5 rounded-full ml-2 shrink-0">
                  {badgeCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Sidebar Footer: Admin Profile & Sign Out */}
      <div className="p-4 border-t border-white/10 shrink-0 space-y-3 bg-neutral-950">
        <div className="flex items-center space-x-2.5">
          <div className="w-9 h-9 rounded-full bg-white/15 text-white flex items-center justify-center font-bold text-xs border border-white/20 shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">
              {adminProfile?.name || 'Administrator'}
            </p>
            <p className="text-[11px] text-neutral-400 truncate">
              {adminProfile?.email || 'admin@flair.local'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full inline-flex items-center justify-center space-x-2 px-3 py-2 bg-white/10 hover:bg-rose-600 text-neutral-100 hover:text-white rounded-xl text-xs font-bold transition-all border border-white/10 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile floating menu button */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        className="md:hidden fixed bottom-5 right-5 z-40 p-3.5 rounded-full bg-neutral-950 text-white shadow-lg border border-white/15 hover:bg-neutral-800"
        aria-label="Open admin navigation"
      >
        <Menu className="w-5 h-5" />
      </button>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-neutral-950 text-white flex flex-col h-full shadow-xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Desktop Fixed Sidebar */}
      <aside className="w-64 bg-neutral-950 text-white border-r border-neutral-900 hidden md:flex flex-col shadow-sm z-30 fixed inset-y-0 left-0 shrink-0">
        {sidebarContent}
      </aside>
    </>
  );
}
