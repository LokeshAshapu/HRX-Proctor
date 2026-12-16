'use client';

import React, { useEffect, useState, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { 
  UserCheck, 
  Clock, 
  User, 
  ArrowLeft, 
  CheckCircle2, 
  Search, 
  X, 
  LogOut, 
  Users, 
  FileText, 
  AlertTriangle, 
  BarChart3,
  Calendar,
  Sparkles,
  LifeBuoy,
  Trash2,
  MailPlus
} from 'lucide-react';
import api from '@/lib/api';
import { sanitizeSearchInput } from '@/lib/sanitize';

interface CandidateUser {
  _id?: string;
  name: string;
  email: string;
  status: string;
  role: string;
  profilePhoto?: string;
  createdAt?: string;
}

function CandidatesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const filterParam = searchParams.get('filter')?.toUpperCase() || searchParams.get('status')?.toUpperCase();
  const isInitialPending = filterParam === 'PENDING' || searchParams.get('tab') === 'approvals';

  const [candidates, setCandidates] = useState<CandidateUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [bulkEmailsText, setBulkEmailsText] = useState('');
  const [bulkExamId, setBulkExamId] = useState('');
  const [examsList, setExamsList] = useState<any[]>([]);
  const [bulkSending, setBulkSending] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'APPROVED' | 'PENDING'>(
    isInitialPending ? 'PENDING' : 'ALL'
  );
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [approvalToast, setApprovalToast] = useState<string | null>(null);
  const [adminProfile, setAdminProfile] = useState<{ name?: string; email?: string } | null>(null);

  useEffect(() => {
    try {
      const u = localStorage.getItem('user');
      if (u) setAdminProfile(JSON.parse(u));
    } catch (e) {}
    api.get('/admin/exams').then(res => setExamsList(res.data?.exams || [])).catch(() => {});
  }, []);

  const handleBulkInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBulkError(null);
    if (!bulkEmailsText.trim()) {
      setBulkError('Please enter at least one student email address.');
      return;
    }
    setBulkSending(true);
    try {
      const res = await api.post('/admin/candidates/bulk-invite', {
        emails: bulkEmailsText,
        examId: bulkExamId || undefined,
      });
      setApprovalToast(
        res.data?.message ||
          `Provisioned ${res.data?.createdCount || 0} student account(s) and emailed login credentials.`
      );
      setBulkEmailsText('');
      setBulkExamId('');
      setIsBulkOpen(false);
      fetchCandidates();
    } catch (err: any) {
      setBulkError(err?.response?.data?.message || 'Failed to invite students.');
    } finally {
      setBulkSending(false);
    }
  };

  useEffect(() => {
    if (filterParam === 'PENDING' || searchParams.get('tab') === 'approvals') {
      setStatusFilter('PENDING');
    } else if (filterParam === 'APPROVED') {
      setStatusFilter('APPROVED');
    } else if (filterParam === 'ALL') {
      setStatusFilter('ALL');
    }
  }, [filterParam, searchParams]);

  const fetchCandidates = () => {
    api.get('/admin/candidates')
      .then(res => {
        const list = res.data.candidates || [];
        setCandidates(list);
        try {
          sessionStorage.setItem('pg_cached_admin_all_candidates', JSON.stringify(list.slice(0, 100)));
        } catch (e) {}
        setLoading(false);
      })
      .catch(err => {
        console.error('Failed to fetch candidates', err);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchCandidates();
  }, []);

  const handleApprove = async (candidateId: string, candidateName: string) => {
    setApprovingId(candidateId);
    try {
      await api.patch(`/admin/candidates/${candidateId}/approve`);
      // Update local state
      setCandidates(prev => 
        prev.map(c => c._id === candidateId ? { ...c, status: 'APPROVED' } : c)
      );
      setApprovalToast(`Candidate "${candidateName}" has been successfully approved! They can now log in and take assigned exams.`);
      setTimeout(() => setApprovalToast(null), 5000);
    } catch (err: any) {
      console.error(err);
      alert(err?.response?.data?.message || 'Failed to approve candidate');
    } finally {
      setApprovingId(null);
    }
  };

  const handleDeleteCandidate = async (candidateId: string, candidateName: string) => {
    if (!confirm(`Are you sure you want to permanently delete candidate "${candidateName || 'this candidate'}"?\n\nThis will remove their profile and all associated exam assignments.`)) {
      return;
    }

    setDeletingId(candidateId);
    try {
      await api.delete(`/admin/candidates/${candidateId}`);
      setCandidates(prev => prev.filter(c => c._id !== candidateId));
      setApprovalToast(`Candidate "${candidateName}" has been successfully deleted.`);
      setTimeout(() => setApprovalToast(null), 5000);
    } catch (err: any) {
      console.error(err);
      alert(err?.response?.data?.message || 'Failed to delete candidate');
    } finally {
      setDeletingId(null);
    }
  };

  const pendingCount = useMemo(() => {
    return candidates.filter(c => {
      const s = (c.status || '').toUpperCase();
      return s === 'PENDING_VERIFICATION' || s === 'PENDING';
    }).length;
  }, [candidates]);

  const approvedCount = useMemo(() => {
    return candidates.filter(c => {
      const s = (c.status || '').toUpperCase();
      return s === 'APPROVED' || s === 'VERIFIED';
    }).length;
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);

    return candidates.filter(c => {
      const normStatus = (c.status || '').toUpperCase();
      const isApproved = normStatus === 'APPROVED' || normStatus === 'VERIFIED';
      const isPending = normStatus === 'PENDING_VERIFICATION' || normStatus === 'PENDING';

      const matchesStatus = 
        statusFilter === 'ALL' ||
        (statusFilter === 'APPROVED' && isApproved) ||
        (statusFilter === 'PENDING' && isPending);

      if (!matchesStatus) return false;
      if (tokens.length === 0) return true;

      const blob = `${c.name || ''} ${c.email || ''} ${c.status || ''} ${isApproved ? 'approved' : 'pending unapproved'}`.toLowerCase();
      return tokens.every(t => blob.includes(t));
    });
  }, [candidates, searchQuery, statusFilter]);

  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-7xl mx-auto px-6 py-12">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-neutral-900 tracking-tight flex items-center">
              <Users className="w-7 h-7 mr-2.5 text-[#0072B1] shrink-0" /> Candidates Directory &amp; Approvals
            </h1>
            <p className="text-neutral-500 text-sm mt-1">
              Provision student accounts in bulk with strong auto-generated passwords, approve access, and manage assessments.
            </p>
          </div>

          <button
            type="button"
            onClick={() => { setBulkError(null); setIsBulkOpen(true); }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0072B1] hover:bg-[#005A8D] text-white text-sm font-bold shadow-xs transition-colors shrink-0 cursor-pointer"
          >
            <MailPlus className="w-4 h-4" />
            Bulk Invite Students
          </button>
        </div>

        {/* Approval Success Banner */}
        {approvalToast && (
          <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between animate-fadeIn shadow-xs">
            <div className="flex items-center text-emerald-800 text-sm font-semibold">
              <CheckCircle2 className="w-5 h-5 mr-2 text-emerald-700 shrink-0" />
              <span>{approvalToast}</span>
            </div>
            <button 
              onClick={() => setApprovalToast(null)} 
              className="text-emerald-700 hover:text-emerald-900 p-1 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Search and Filters Bar */}
        <div className="mb-6 flex flex-col sm:flex-row gap-4 justify-between items-center bg-white p-4 rounded-xl border border-neutral-200 shadow-xs">
          <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 absolute left-3 top-3 text-neutral-400" />
            <input 
              type="text" 
              placeholder="Search candidate name, email, status..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(sanitizeSearchInput(e.target.value))}
              className="w-full bg-neutral-50 border border-neutral-200 rounded-xl pl-9 pr-9 py-2 text-sm text-neutral-800 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-neutral-950/20 focus:border-neutral-950 transition shadow-xs"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-2.5 text-neutral-400 hover:text-neutral-600 transition-colors p-0.5 rounded-full hover:bg-neutral-200"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center space-x-1 bg-neutral-100 p-1 rounded-xl text-xs font-semibold w-full sm:w-auto">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`px-3.5 py-1.5 rounded-lg transition-all ${
                statusFilter === 'ALL' 
                  ? 'bg-white text-neutral-900 shadow-xs font-bold' 
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              All Candidates ({candidates.length})
            </button>
            <button
              onClick={() => setStatusFilter('APPROVED')}
              className={`px-3.5 py-1.5 rounded-lg transition-all ${
                statusFilter === 'APPROVED' 
                  ? 'bg-white text-emerald-700 shadow-xs font-bold' 
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Approved ({approvedCount})
            </button>
            <button
              onClick={() => setStatusFilter('PENDING')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center ${
                statusFilter === 'PENDING' 
                  ? 'bg-amber-500 text-white shadow-xs font-bold' 
                  : pendingCount > 0 
                    ? 'text-amber-700 bg-amber-50 hover:bg-amber-100' 
                    : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Pending Approval ({pendingCount})
              {pendingCount > 0 && statusFilter !== 'PENDING' && (
                <span className="ml-1.5 w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              )}
            </button>
          </div>
        </div>

        {/* Candidates Table */}
        <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-neutral-50 border-b border-neutral-200">
                <tr>
                  <th className="px-6 py-4 text-sm font-semibold text-neutral-600 uppercase tracking-wider align-middle text-left">Candidate Name</th>
                  <th className="px-6 py-4 text-sm font-semibold text-neutral-600 uppercase tracking-wider align-middle text-left">Email Address</th>
                  <th className="px-6 py-4 text-sm font-semibold text-neutral-600 uppercase tracking-wider align-middle text-center">Registration Date</th>
                  <th className="px-6 py-4 text-sm font-semibold text-neutral-600 uppercase tracking-wider align-middle text-center">Approval Status</th>
                  <th className="px-6 py-4 text-sm font-semibold text-neutral-600 uppercase tracking-wider align-middle text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-14 text-center text-neutral-500 font-semibold">
                      <div className="w-7 h-7 border-3 border-neutral-950/30 border-t-neutral-950 rounded-full animate-spin mx-auto mb-2" />
                      Loading candidate records...
                    </td>
                  </tr>
                ) : filteredCandidates.length > 0 ? filteredCandidates.map((candidate) => {
                  const normStatus = (candidate.status || '').toUpperCase();
                  const isApproved = normStatus === 'APPROVED' || normStatus === 'VERIFIED';
                  const isPending = normStatus === 'PENDING_VERIFICATION' || normStatus === 'PENDING';

                  return (
                    <tr key={candidate._id} className="hover:bg-neutral-50/80 transition">
                      <td className="px-6 py-4 align-middle text-left">
                        <div className="flex items-center">
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold mr-3 shrink-0 shadow-2xs ${
                            isApproved ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-100 text-amber-700'
                          }`}>
                            {candidate.name ? candidate.name.charAt(0).toUpperCase() : 'C'}
                          </div>
                          <div>
                            <span className="font-bold text-neutral-900 block">{candidate.name || 'Candidate'}</span>
                            <span className="text-xs text-neutral-400">Role: {candidate.role || 'CANDIDATE'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 align-middle text-left">
                        <span className="font-medium text-neutral-700">{candidate.email}</span>
                      </td>
                      <td className="px-6 py-4 align-middle text-center text-xs text-neutral-500 font-medium">
                        {candidate.createdAt ? (
                          <div className="inline-flex items-center space-x-1 bg-neutral-100 px-2.5 py-1 rounded-md">
                            <Calendar className="w-3.5 h-3.5 text-neutral-400 mr-1" />
                            <span>{new Date(candidate.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                          </div>
                        ) : (
                          <span className="text-neutral-400">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4 align-middle text-center">
                        <div className="inline-flex items-center justify-center">
                          <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide
                            ${isApproved ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 
                              isPending ? 'bg-amber-100 text-amber-700 border border-amber-200' : 
                              'bg-neutral-100 text-neutral-600 border border-neutral-200'}`}>
                            {isApproved && <CheckCircle2 className="w-3.5 h-3.5 mr-1" />}
                            {isPending && <Clock className="w-3.5 h-3.5 mr-1" />}
                            {isPending ? 'PENDING APPROVAL' : isApproved ? 'APPROVED' : candidate.status}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 align-middle text-center">
                        <div className="inline-flex items-center justify-center space-x-2">
                          {!isApproved ? (
                            <button
                              onClick={() => handleApprove(candidate._id as string, candidate.name)}
                              disabled={approvingId === candidate._id}
                              className="inline-flex items-center px-3 py-1.5 bg-emerald-700 text-white text-xs font-bold rounded-lg hover:bg-emerald-800 active:scale-95 transition shadow-2xs cursor-pointer disabled:opacity-50"
                            >
                              <UserCheck className="w-3.5 h-3.5 mr-1" />
                              {approvingId === candidate._id ? 'Approving...' : 'Approve'}
                            </button>
                          ) : (
                            <span className="inline-flex items-center text-xs text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                              <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Verified
                            </span>
                          )}

                          {/* Delete Candidate Button */}
                          <button
                            type="button"
                            onClick={() => handleDeleteCandidate(candidate._id as string, candidate.name)}
                            disabled={deletingId === candidate._id}
                            className="inline-flex items-center px-2.5 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 hover:text-rose-800 border border-rose-200 text-xs font-bold rounded-lg active:scale-95 transition shadow-2xs cursor-pointer disabled:opacity-50"
                            title={`Delete candidate ${candidate.name || ''}`}
                          >
                            <Trash2 className="w-3.5 h-3.5 mr-1 text-rose-600" />
                            <span>{deletingId === candidate._id ? 'Deleting...' : 'Delete'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan={5} className="px-6 py-14 text-center text-neutral-500">
                      {searchQuery ? (
                        <div>
                          <Search className="w-10 h-10 text-neutral-300 mx-auto mb-2" />
                          <p className="font-semibold text-neutral-700">No candidates match &quot;{searchQuery}&quot;</p>
                          <p className="text-xs text-neutral-400 mt-1">Try searching by candidate name, email, or approval status.</p>
                          <button
                            onClick={() => setSearchQuery('')}
                            className="mt-3 px-3 py-1 bg-neutral-100 hover:bg-neutral-200 text-neutral-600 rounded-lg text-xs font-semibold transition"
                          >
                            Clear Search
                          </button>
                        </div>
                      ) : (
                        <div>
                          <User className="w-12 h-12 text-neutral-300 mx-auto mb-3" />
                          <p className="font-bold text-neutral-700 text-base">No candidates found in this view.</p>
                          <p className="text-xs text-neutral-400 mt-1">
                            {statusFilter === 'PENDING' 
                              ? 'All candidates are currently approved. New candidate registrations will appear here for verification.' 
                              : 'Registered candidates will appear here with verification approvals.'}
                          </p>
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Bulk Invite Students Modal */}
      {isBulkOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-lg w-full p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <h2 className="text-lg font-extrabold text-neutral-950 flex items-center gap-2">
                <MailPlus className="w-5 h-5 text-[#0072B1]" />
                Bulk Invite Students
              </h2>
              <button
                type="button"
                onClick={() => setIsBulkOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleBulkInvite} className="space-y-4">
              {bulkError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  {bulkError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-neutral-700 mb-1.5">
                  Student Email Addresses (comma, space, or newline separated)
                </label>
                <textarea
                  rows={5}
                  required
                  value={bulkEmailsText}
                  onChange={(e) => setBulkEmailsText(e.target.value)}
                  placeholder={'student1@gmail.com\nstudent2@gmail.com\nstudent3@gmail.com'}
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-xl bg-neutral-50 focus:bg-white text-neutral-950 focus:outline-none focus:border-neutral-950 font-mono"
                />
                <p className="text-[11px] text-neutral-500 mt-1">
                  Each student automatically receives a unique 16-character strong password and login link via email.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-700 mb-1.5">
                  Auto-Assign to Exam (Optional)
                </label>
                <select
                  value={bulkExamId}
                  onChange={(e) => setBulkExamId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-950 focus:outline-none focus:border-neutral-950"
                >
                  <option value="">— Do not assign an exam yet —</option>
                  {examsList.map((ex: any) => (
                    <option key={ex._id || ex.id} value={ex._id || ex.id}>
                      {ex.title} ({ex.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsBulkOpen(false)}
                  className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-bold text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bulkSending}
                  className="px-5 py-2 rounded-xl bg-[#0072B1] hover:bg-[#005A8D] text-white text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {bulkSending ? 'Provisioning & Sending...' : 'Create Accounts & Send Emails'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CandidatesPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-neutral-950/30 border-t-neutral-950 rounded-full animate-spin" />
      </div>
    }>
      <CandidatesContent />
    </Suspense>
  );
}
