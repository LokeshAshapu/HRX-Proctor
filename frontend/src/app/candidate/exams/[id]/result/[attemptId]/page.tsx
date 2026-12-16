'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, XCircle, AlertCircle, MailCheck, ShieldCheck } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import api from '@/lib/api';

export default function ExamResultPage() {
  const params = useParams();
  const attemptId = String(params?.attemptId || '');

  const [result, setResult] = useState<any>(null);
  const [answers, setAnswers] = useState<any[]>([]);
  const [answerKeyReleased, setAnswerKeyReleased] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!attemptId) return;
    api
      .get(`/candidate/results/${attemptId}`)
      .then((res) => {
        setResult(res.data.result);
        setAnswers(res.data.answers || []);
        setAnswerKeyReleased(Boolean(res.data.answerKeyReleased));
      })
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load result.'))
      .finally(() => setLoading(false));
  }, [attemptId]);

  const passed = Boolean(result?.pass);

  return (
    <div className="min-h-screen bg-[#EEF2FF]/40 flex flex-col font-sans">
      <header className="bg-[#EEF2FF]/90 backdrop-blur-md border-b border-indigo-100 px-6 h-16 flex items-center justify-between">
        <Link href="/candidate/dashboard">
          <BrandLogo size="sm" variant="dark" />
        </Link>
        <Link
          href="/candidate/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 hover:text-[#4F46E5]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </Link>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-6 py-10 space-y-6">
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-3 border-indigo-100 border-t-[#4F46E5] rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : (
          <>
            {/* Email Delivery Confirmation Banner */}
            <div className="flex items-center gap-3 p-4 rounded-xl bg-[#EEF2FF] border border-indigo-200 text-cyan-950 text-xs sm:text-sm font-medium">
              <MailCheck className="w-5 h-5 text-[#4F46E5] shrink-0" />
              <span>
                Your examination has been submitted and your score summary has been sent to your registered email address.
              </span>
            </div>

            {/* Score Summary Card */}
            <div className="bg-white rounded-2xl border border-indigo-100 p-6 sm:p-8 shadow-xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-neutral-100 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#4F46E5]">
                    Examination Result
                  </p>
                  <h1 className="text-2xl font-extrabold text-neutral-950 mt-1">
                    {result?.examId?.title || 'Assessment Summary'}
                  </h1>
                </div>
                <span
                  className={`px-4 py-1.5 rounded-full text-xs font-bold border self-start sm:self-auto ${
                    passed
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {passed ? 'PASSED' : 'FAILED'} &bull; {result?.status || 'SUBMITTED'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-[#EEF2FF]/60 border border-indigo-100">
                  <p className="text-xs font-semibold text-neutral-500">Score</p>
                  <p className="text-2xl font-extrabold text-neutral-950 mt-1">
                    {result?.obtainedMarks ?? 0} / {result?.totalMarks ?? 0}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#EEF2FF]/60 border border-indigo-100">
                  <p className="text-xs font-semibold text-neutral-500">Percentage</p>
                  <p className="text-2xl font-extrabold text-[#4F46E5] mt-1">
                    {Math.round(result?.percentage ?? 0)}%
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-100">
                  <p className="text-xs font-semibold text-neutral-500">Correct</p>
                  <p className="text-2xl font-extrabold text-emerald-700 mt-1">
                    {result?.correct ?? 0} / {result?.totalQuestions ?? 0}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-rose-50/50 border border-rose-100">
                  <p className="text-xs font-semibold text-neutral-500">Wrong / Skipped</p>
                  <p className="text-2xl font-extrabold text-rose-700 mt-1">
                    {result?.wrong ?? 0} / {result?.unanswered ?? 0}
                  </p>
                </div>
              </div>
            </div>

            {/* Anti-cheating 24h Answer Key Notice OR Full Answer Key */}
            {!answerKeyReleased ? (
              <div className="bg-white rounded-2xl border border-indigo-100 p-6 shadow-xs flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] text-[#4F46E5] border border-indigo-100 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-neutral-950">
                    Answer Key Protected for 24 Hours
                  </h2>
                  <p className="text-xs text-neutral-600 mt-1 leading-relaxed">
                    To prevent answer sharing during active exam windows, individual question answers are withheld for 24 hours after submission. Your detailed question-and-answer copy will be emailed to your registered inbox automatically after 24 hours.
                  </p>
                </div>
              </div>
            ) : (
              answers.length > 0 && (
                <div className="bg-white rounded-2xl border border-indigo-100 p-6 sm:p-8 shadow-xs space-y-4">
                  <h2 className="text-lg font-extrabold text-neutral-950">Question Breakdown</h2>
                  <div className="space-y-3">
                    {answers.map((a) => (
                      <div
                        key={a.questionId}
                        className={`p-4 rounded-xl border ${
                          a.isCorrect
                            ? 'bg-emerald-50/40 border-emerald-200'
                            : 'bg-rose-50/30 border-rose-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5">
                            {a.isCorrect ? (
                              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                            ) : (
                              <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                            )}
                            <div>
                              <p className="text-sm font-bold text-neutral-950">
                                Q{a.questionNumber}. {a.questionText}
                              </p>
                              <div className="mt-2 text-xs space-y-1">
                                <p className="text-neutral-700">
                                  <span className="font-semibold">Your Answer:</span>{' '}
                                  {a.candidateSelectedText || 'Not answered'}
                                </p>
                                <p className="text-emerald-800">
                                  <span className="font-semibold">Correct Answer:</span>{' '}
                                  {a.correctAnswerText}
                                </p>
                                {a.explanation && (
                                  <p className="text-neutral-500 pt-1">{a.explanation}</p>
                                )}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-bold text-neutral-700 shrink-0">
                            {a.marksAwarded} / {a.marks} pts
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            )}
          </>
        )}
      </main>
    </div>
  );
}
