'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, XCircle, AlertCircle, Clock } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import api from '@/lib/api';

export default function ExamResultPage() {
  const params = useParams();
  const attemptId = String(params?.attemptId || '');

  const [result, setResult] = useState<any>(null);
  const [pendingReview, setPendingReview] = useState(false);
  const [answers, setAnswers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!attemptId) return;
    api
      .get(`/candidate/results/${attemptId}`)
      .then((res) => {
        setResult(res.data.result);
        setPendingReview(Boolean(res.data.pendingReview || res.data.result?.status !== 'APPROVED'));
        setAnswers(res.data.answers || []);
      })
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load result.'))
      .finally(() => setLoading(false));
  }, [attemptId]);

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

      <main className="flex-1 max-w-4xl w-full mx-auto px-6 py-10 space-y-6">
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-3 border-neutral-200 border-t-neutral-950 rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : pendingReview ? (
          <div className="bg-white rounded-2xl border border-neutral-200 p-8 sm:p-10 shadow-xs text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-cyan-50 border border-cyan-200 text-cyan-700 flex items-center justify-center mx-auto">
              <Clock className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-extrabold text-neutral-950">
              Evaluation In Progress
            </h1>
            <p className="text-sm text-neutral-600 max-w-md mx-auto leading-relaxed">
              Your examination submission has been recorded. Official scores and answer breakdowns will only be released after the administrator completes evaluation.
            </p>
            <div className="pt-2">
              <span className="inline-flex items-center px-4 py-1.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                Status: {result?.status || 'PENDING'} REVIEW
              </span>
            </div>
            <p className="text-xs text-neutral-500">
              You will receive an email notification as soon as your result is approved.
            </p>
          </div>
        ) : (
          <>
            <div className="bg-white rounded-2xl border border-neutral-200 p-6 sm:p-8 shadow-xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-neutral-100 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-cyan-600">
                    Examination Result
                  </p>
                  <h1 className="text-2xl font-extrabold text-neutral-950 mt-1">
                    {result?.examId?.title || 'Assessment Summary'}
                  </h1>
                </div>
                <span
                  className={`px-4 py-1.5 rounded-full text-xs font-bold border ${
                    result?.pass
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {result?.pass ? 'PASSED' : 'FAILED'} • {result?.status || 'PENDING'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200">
                  <p className="text-xs font-semibold text-neutral-500">Score</p>
                  <p className="text-xl font-extrabold text-neutral-950 mt-1">
                    {result?.obtainedMarks ?? 0} / {result?.totalMarks ?? 0}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200">
                  <p className="text-xs font-semibold text-neutral-500">Percentage</p>
                  <p className="text-xl font-extrabold text-neutral-950 mt-1">
                    {(result?.percentage ?? 0).toFixed(1)}%
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200">
                  <p className="text-xs font-semibold text-neutral-500">Correct</p>
                  <p className="text-xl font-extrabold text-emerald-700 mt-1">{result?.correct ?? 0}</p>
                </div>
                <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200">
                  <p className="text-xs font-semibold text-neutral-500">Wrong</p>
                  <p className="text-xl font-extrabold text-rose-700 mt-1">{result?.wrong ?? 0}</p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-neutral-200 p-6 shadow-xs space-y-4">
              <h2 className="text-base font-bold text-neutral-950">Answer Breakdown</h2>
              <div className="space-y-3">
                {answers.map((a, idx) => (
                  <div
                    key={a.questionId || idx}
                    className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-neutral-500">Question {a.questionNumber || idx + 1}</span>
                      {a.isCorrect ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Correct (+{a.marksAwarded})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700">
                          <XCircle className="w-3.5 h-3.5" /> Incorrect ({a.marksAwarded})
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-neutral-950">{a.questionText}</p>
                    <p className="text-xs text-neutral-600">
                      Your Answer:{' '}
                      <span className="font-bold text-neutral-900">
                        {a.candidateSelectedAnswer !== null && a.candidateSelectedAnswer !== undefined
                          ? String(a.candidateSelectedAnswer)
                          : 'Unanswered'}
                      </span>{' '}
                      • Correct:{' '}
                      <span className="font-bold text-emerald-700">{String(a.correctAnswer)}</span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
