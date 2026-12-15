'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Camera,
  Mic,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import api from '@/lib/api';

export default function SystemCheckPage() {
  const params = useParams();
  const router = useRouter();
  const examId = String(params?.id || '');

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [exam, setExam] = useState<any>(null);
  const [cameraOk, setCameraOk] = useState(false);
  const [micOk, setMicOk] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!examId) return;
    api
      .get(`/candidate/exams/${examId}`)
      .then((res) => setExam(res.data.exam))
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load exam details.'));

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [examId]);

  const runDeviceCheck = async () => {
    setChecking(true);
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraOk(stream.getVideoTracks().length > 0);
      setMicOk(stream.getAudioTracks().length > 0);
    } catch (err: any) {
      setCameraOk(false);
      setMicOk(false);
      setError(
        err?.message ||
          'Camera or microphone access was denied. Please allow permissions in your browser and try again.'
      );
    } finally {
      setChecking(false);
    }
  };

  const handleProceed = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
    }
    router.push(`/candidate/exams/${examId}/waiting-room`);
  };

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

      <main className="flex-1 max-w-3xl w-full mx-auto px-6 py-10 space-y-6">
        <div className="bg-white rounded-2xl border border-neutral-200 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-neutral-100 pb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-cyan-600">
                Step 1 of 2 • Pre-Exam Check
              </p>
              <h1 className="text-2xl font-extrabold text-neutral-950 mt-1">
                System &amp; Device Verification
              </h1>
              {exam?.title && (
                <p className="text-sm text-neutral-500 mt-1">
                  Examination: <span className="font-semibold text-neutral-900">{exam.title}</span>
                </p>
              )}
            </div>
            <ShieldCheck className="w-8 h-8 text-cyan-600 shrink-0" />
          </div>

          {error && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="aspect-video bg-neutral-950 rounded-xl overflow-hidden border border-neutral-200 flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className={`w-full h-full object-cover ${cameraOk ? 'block' : 'hidden'}`}
              />
              {!cameraOk && (
                <div className="text-center p-4 text-neutral-400">
                  <Camera className="w-8 h-8 mx-auto mb-2 opacity-70" />
                  <p className="text-xs">Camera preview will appear here</p>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div
                className={`p-3.5 rounded-xl border flex items-center justify-between ${
                  cameraOk
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Camera className="w-4 h-4" />
                  <span className="text-sm font-semibold">Webcam</span>
                </div>
                {cameraOk ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <span className="text-xs font-medium">Not tested</span>
                )}
              </div>

              <div
                className={`p-3.5 rounded-xl border flex items-center justify-between ${
                  micOk
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Mic className="w-4 h-4" />
                  <span className="text-sm font-semibold">Microphone</span>
                </div>
                {micOk ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <span className="text-xs font-medium">Not tested</span>
                )}
              </div>

              <button
                type="button"
                onClick={runDeviceCheck}
                disabled={checking}
                className="w-full py-2.5 px-4 rounded-xl bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                {checking ? 'Checking Devices...' : cameraOk ? 'Re-test Camera & Mic' : 'Test Camera & Microphone'}
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-neutral-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-neutral-500">
              Ensure your face is clearly visible and you are in a quiet, well-lit room.
            </p>
            <button
              type="button"
              onClick={handleProceed}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              Proceed to Waiting Room
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
