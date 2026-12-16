'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Users,
  UserPlus,
  UserMinus,
  RotateCcw,
  Search,
  CheckCircle2,
  AlertCircle,
  FileText,
} from 'lucide-react';
import api from '@/lib/api';

export default function ExamAssignPage() {
  const params = useParams();
  const examId = String(params?.id || '');

  const [exam, setExam] = useState<any>(null);
  const [assigned, setAssigned] = useState<any[]>([]);
  const [allCandidates, setAllCandidates] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [assigningAll, setAssigningAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!examId) return;
    setLoading(true);
    setError(null);
    try {
      const [examRes, assignedRes, candRes] = await Promise.all([
        api.get(`/admin/exams/${examId}`),
        api.get(`/admin/exams/${examId}/candidates`),
        api.get('/admin/candidates'),
      ]);
      setExam(examRes.data.exam);
      setAssigned(assignedRes.data.candidates || []);
      setAllCandidates(candRes.data.candidates || []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to load candidates for assignment.');
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const assignedCandidateIds = useMemo(() => {
    const set = new Set<string>();
    assigned.forEach((a: any) => {
      const cId = a.candidateId?._id || a.candidateId?.id || a.candidateId;
      if (cId) set.add(String(cId));
    });
    return set;
  }, [assigned]);

  const unassignedCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allCandidates.filter((c: any) => {
      const cId = String(c._id || c.id);
      if (assignedCandidateIds.has(cId)) return false;
      if (!q) return true;
      return (
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.email || '').toLowerCase().includes(q)
      );
    });
  }, [allCandidates, assignedCandidateIds, searchQuery]);

  const filteredAssigned = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return assigned;
    return assigned.filter((a: any) => {
      const name = String(a.candidateId?.name || '').toLowerCase();
      const email = String(a.candidateId?.email || '').toLowerCase();
      return name.includes(q) || email.includes(q);
    });
  }, [assigned, searchQuery]);

  const handleAssign = async (candidateId: string) => {
    setBusyId(candidateId);
    setError(null);
    setSuccessMsg(null);
    try {
      await api.post(`/admin/exams/${examId}/assign`, { candidateId });
      setSuccessMsg('Candidate assigned to exam successfully.');
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to assign candidate.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignAll = async () => {
    setAssigningAll(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const approvedIds = allCandidates
        .filter((c: any) => c.status === 'APPROVED')
        .map((c: any) => String(c._id || c.id));
      const res = await api.post(`/admin/exams/${examId}/assign-all`, {
        candidateIds: approvedIds.length > 0 ? approvedIds : undefined,
      });
      setSuccessMsg(res.data?.message || 'All candidates assigned.');
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to assign all candidates.');
    } finally {
      setAssigningAll(false);
    }
  };

  const handleUnassign = async (candidateId: string) => {
    setBusyId(candidateId);
    setError(null);
    setSuccessMsg(null);
    try {
      await api.delete(`/admin/exams/${examId}/assign/${candidateId}`);
      setSuccessMsg('Candidate unassigned.');
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to unassign candidate.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAllowRewrite = async (candidateId: string) => {
    setBusyId(candidateId);
    setError(null);
    setSuccessMsg(null);
    try {
      await api.post(`/admin/exams/${examId}/allow-rewrite/${candidateId}`);
      setSuccessMsg('Rewrite permission granted.');
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to grant rewrite.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center py-24">
        <div className="w-8 h-8 border-3 border-neutral-200 border-t-neutral-950 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex-1 bg-neutral-50/50 min-h-screen">
      <header className="bg-white border-b border-neutral-200 px-6 sm:px-8 py-5 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin/exams"
              className="p-2 rounded-xl border border-neutral-200 text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950 transition-colors"
              title="Back to Exam Management"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold text-neutral-950 truncate">
                  {exam?.title || 'Exam'} — Assign Candidates
                </h1>
                {exam?.status && (
                  <span className="px-2.5 py-0.5 text-[11px] font-bold rounded-full bg-neutral-100 border border-neutral-200 text-neutral-800">
                    {exam.status}
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-500 mt-0.5">
                {assigned.length} assigned • {unassignedCandidates.length} available
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href={`/admin/exams/${examId}/questions`}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-900 text-xs font-bold transition-colors"
            >
              <FileText className="w-4 h-4" />
              Manage Questions
            </Link>
            <button
              type="button"
              onClick={handleAssignAll}
              disabled={assigningAll || allCandidates.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0072B1] hover:bg-[#005A8D] text-white text-xs font-bold transition-colors shadow-xs disabled:opacity-60 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {assigningAll ? 'Assigning...' : 'Assign All Approved'}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 sm:px-8 py-8 space-y-6">
        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search candidates by name or email..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-neutral-200 rounded-xl text-neutral-900 focus:outline-none focus:border-neutral-950"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Available Candidates */}
          <div className="bg-white rounded-2xl border border-neutral-200 p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-neutral-950 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0072B1]" />
              Available Candidates ({unassignedCandidates.length})
            </h2>

            {unassignedCandidates.length === 0 ? (
              <div className="text-center py-10 border border-dashed border-neutral-200 rounded-xl">
                <p className="text-sm font-semibold text-neutral-700">No unassigned candidates found</p>
                <p className="text-xs text-neutral-500 mt-1">
                  All registered candidates are assigned or match no filter.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                {unassignedCandidates.map((c: any) => {
                  const cId = String(c._id || c.id);
                  return (
                    <div
                      key={cId}
                      className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-neutral-950 truncate">{c.name}</p>
                        <p className="text-xs text-neutral-500 truncate">{c.email}</p>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 text-[10px] font-bold rounded-full ${
                            c.status === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAssign(cId)}
                        disabled={busyId === cId}
                        className="px-3.5 py-2 rounded-xl bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-bold transition-colors shrink-0 disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        {busyId === cId ? 'Assigning...' : 'Assign'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Assigned Candidates */}
          <div className="bg-white rounded-2xl border border-neutral-200 p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-neutral-950 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Assigned Candidates ({filteredAssigned.length})
            </h2>

            {filteredAssigned.length === 0 ? (
              <div className="text-center py-10 border border-dashed border-neutral-200 rounded-xl">
                <p className="text-sm font-semibold text-neutral-700">No candidates assigned yet</p>
                <p className="text-xs text-neutral-500 mt-1">
                  Assign candidates individually from the left or click &quot;Assign All Approved&quot;.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                {filteredAssigned.map((a: any) => {
                  const cand = a.candidateId || {};
                  const cId = String(cand._id || cand.id || a.candidateId);
                  return (
                    <div
                      key={String(a._id || a.id || cId)}
                      className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-neutral-950 truncate">
                          {cand.name || 'Candidate'}
                        </p>
                        <p className="text-xs text-neutral-500 truncate">{cand.email || ''}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-neutral-200 text-neutral-900">
                            {a.attemptStatus || a.status || 'ASSIGNED'}
                          </span>
                          <span className="text-[11px] text-neutral-500">
                            Allowed: {a.allowedAttempts || 1}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAllowRewrite(cId)}
                          disabled={busyId === cId}
                          className="p-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-800 text-xs font-semibold transition-colors cursor-pointer"
                          title="Allow Rewrite"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUnassign(cId)}
                          disabled={busyId === cId}
                          className="p-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer"
                          title="Unassign Candidate"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
