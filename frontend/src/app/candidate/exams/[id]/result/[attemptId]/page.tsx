'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, AlertCircle, Clock, MailCheck } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import api from '@/lib/api';

export default function ExamResultPage() {
  const params = useParams();
  const attemptId = String(params?.attemptId || '');

  const [result, setResult] = useState<any>(null);
  const [pendingReview, setPendingReview] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!attemptId) return;
    api
      .get(`/candidate/results/${attemptId}`)
      .then((res) => {
        setResult(res.data.result);
        setPendingReview(Boolean(res.data.pendingReview || res.data.result?.status !== 'APPROVED'));
      })
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load result status.'))
      .finally(() => setLoading(false));
  }, [attemptId]);

  const statusLabel = result?.status || 'PENDING';

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col font-sans">
      <header className="bg-white border-b border-neutral-200 px-6 h-16 flex items-center justify-between">
        <Link href="/candidate/dashboard">
          <BrandLogo size="sm" variant="dark" />
        </Link>
        <Link
          href="/candidate/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 hover:text-neutral-950"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </Link>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-6 py-12">
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-3 border-neutral-200 border-t-neutral-950 rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-neutral-200 p-8 sm:p-10 shadow-xs text-center space-y-4">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto border ${
                pendingReview
                  ? 'bg-cyan-50 border-cyan-200 text-cyan-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
              }`}
            >
              {pendingReview ? <Clock className="w-7 h-7" /> : <MailCheck className="w-7 h-7" />}
            </div>

            <h1 className="text-2xl font-extrabold text-neutral-950">
              {pendingReview ? 'Evaluation In Progress' : 'Result Sent to Your Email'}
            </h1>

            {result?.examId?.title && (
              <p className="text-sm font-bold text-neutral-700">{result.examId.title}</p>
            )}

            <p className="text-sm text-neutral-600 max-w-md mx-auto leading-relaxed">
              {pendingReview
                ? 'Your examination submission has been recorded. Official scores and evaluation updates are sent directly to your registered email address once the administrator completes review.'
                : 'Your official assessment evaluation is complete. Scores, pass/fail status, and updates are delivered exclusively to your registered email address and are not displayed on the portal.'}
            </p>

            <div className="pt-2">
              <span
                className={`inline-flex items-center px-4 py-1.5 rounded-full text-xs font-bold border ${
                  statusLabel === 'APPROVED'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : statusLabel === 'REJECTED'
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                Status: {statusLabel === 'APPROVED' ? 'EVALUATED & EMAILED' : `${statusLabel} REVIEW`}
              </span>
            </div>

            <p className="text-xs text-neutral-500 pt-1">
              Please check your registered inbox (including spam/promotions) for all HRX Proctor updates.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
