'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, BookOpen, AlertCircle, Hand } from 'lucide-react';
import api from '@/lib/api';

export default function WaitingRoomPage() {
  const params = useParams();
  const router = useRouter();
  const examId = String(params?.id || '');

  const [exam, setExam] = useState<any>(null);
  const [candidateName, setCandidateName] = useState('Candidate');
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        const u = JSON.parse(userStr);
        if (u?.name) setCandidateName(u.name);
      }
    } catch {}

    if (!examId) return;
    api
      .get(`/candidate/exams/${examId}`)
      .then((res) => setExam(res.data.exam))
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load exam details.'))
      .finally(() => setLoading(false));
  }, [examId]);

  const handleStartExam = async () => {
    setStarting(true);
    setError(null);
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setError('You appear to be offline. A stable internet connection is required to start.');
        return;
      }
      if (typeof window !== 'undefined' && (window.screen as any)?.isExtended) {
        setError('External or secondary display detected. Please disconnect extra monitors before starting.');
        return;
      }
      if (navigator.mediaDevices?.getUserMedia) {
        let verifyStream: MediaStream | null = null;
        try {
          verifyStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
          const vTrack = verifyStream.getVideoTracks()[0];
          const aTrack = verifyStream.getAudioTracks()[0];
          if (!vTrack || !aTrack) {
            setError('Both webcam and microphone permissions are required to start the examination.');
            return;
          }
          if (/obs|virtual|manycam|snap camera|xsplit|droidcam|iriun|epoccam|splitcam/i.test(vTrack.label || '')) {
            setError(`Virtual camera (${vTrack.label}) is not permitted. Switch to a physical webcam.`);
            return;
          }
        } catch {
          setError('Camera and microphone permissions are required. Please allow access in your browser and try again.');
          return;
        } finally {
          verifyStream?.getTracks().forEach((t) => t.stop());
        }
      }

      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }
      const res = await api.post(`/candidate/exams/${examId}/start`);
      const attemptId = res.data?.attempt?._id || res.data?.attempt?.id;
      if (!attemptId) {
        setError('Could not initialize examination attempt.');
        return;
      }
      router.push(`/candidate/exams/${examId}/attempt/${attemptId}`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to start examination.');
    } finally {
      setStarting(false);
    }
  };

  const instructionsList = [
    'Please keep your physical webcam and microphone turned on throughout the examination. Virtual cameras (e.g., OBS, ManyCam) are not permitted.',
    'Single-display environment is mandatory: disconnect any external or secondary monitors before starting.',
    'Keep your face centered and your gaze on the examination screen. Looking away repeatedly, leaving your seat, or having multiple faces in frame will be flagged.',
    'Fullscreen mode is mandatory. Exiting fullscreen, switching tabs, losing window focus, right-clicking, or pressing developer/screen-capture shortcuts will be flagged with a snapshot.',
    'Mobile phones, secondary screens, and prohibited electronic devices are monitored by AI sensing and will trigger an evidence capture.',
    'External voices and suspicious background audio are continuously monitored and logged with a snapshot and reason.',
    'If a violation is detected, you will see an on-screen notice, and your exam will continue until you click Submit or the timer ends.',
    ...(exam?.instructions ? [exam.instructions] : []),
  ];

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-neutral-950 font-sans">
      <main className="max-w-4xl mx-auto px-6 sm:px-10 py-10 sm:py-14">
        {/* Top Back Link */}
        <Link
          href="/candidate/dashboard"
          className="inline-flex items-center gap-2 text-sm font-medium text-neutral-600 hover:text-neutral-950 transition-colors mb-10"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to dashboard</span>
        </Link>

        {loading ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-3 border-neutral-200 border-t-neutral-950 rounded-full animate-spin" />
          </div>
        ) : (
          <div className="space-y-8">
            {/* Greeting Section */}
            <section className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] border border-indigo-200/80 text-[#4F46E5] flex items-center justify-center">
                <Hand className="w-5 h-5" />
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-neutral-950 tracking-tight">
                Hello, {candidateName}!
              </h1>
              <div className="text-sm text-neutral-600 leading-relaxed space-y-1">
                <p>Welcome to the HRXam online assessment portal by HRX Tech Solutions.</p>
                <p>
                  The next step of your assessment is an AI-proctored online examination. Please review the details and instructions carefully. Good luck!
                </p>
              </div>
            </section>

            <hr className="border-neutral-200" />

            {error && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Exam Overview & Start CTA */}
            <section className="space-y-4">
              <h2 className="text-xl font-bold text-neutral-950">
                {exam?.title || 'Online Examination'}
              </h2>

              <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-sm text-neutral-600">
                <span>
                  Duration:{' '}
                  <strong className="text-neutral-950">{exam?.duration || 60} Minutes</strong>
                </span>
                <span>
                  Attempts:{' '}
                  <strong className="text-neutral-950">
                    {exam?.attemptsUsed ?? 0} / {exam?.allowedAttempts ?? 1}
                  </strong>
                </span>
                {exam?.endAt ? (
                  <span>
                    Deadline:{' '}
                    <strong className="text-neutral-950">
                      {new Date(exam.endAt).toLocaleString()}
                    </strong>
                  </span>
                ) : (
                  <span>
                    Proctoring:{' '}
                    <strong className="text-neutral-950">AI Vision + Voice + Fullscreen</strong>
                  </span>
                )}
              </div>

              {exam?.description && (
                <p className="text-sm text-neutral-600 leading-relaxed max-w-3xl">
                  {exam.description}
                </p>
              )}

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none max-w-2xl">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-[#4F46E5]"
                />
                <span className="text-xs text-neutral-600 font-medium">
                  I agree to enable fullscreen mode, webcam, and microphone monitoring for this examination.
                </span>
              </label>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleStartExam}
                  disabled={!agreed || starting}
                  className="px-6 py-2.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
                >
                  {starting
                    ? 'Starting examination...'
                    : exam?.hasActiveAttempt
                    ? "Let's resume the exam"
                    : "Let's start the exam"}
                </button>
              </div>
            </section>

            <hr className="border-neutral-200" />

            {/* Instruction List */}
            <section className="space-y-4">
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-5 h-5 text-neutral-800" />
                <h2 className="text-lg font-bold text-neutral-950">Instruction</h2>
              </div>

              <ul className="space-y-3">
                {instructionsList.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm text-neutral-700 leading-relaxed">
                    <ArrowRight className="w-4 h-4 text-neutral-500 shrink-0 mt-1" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
