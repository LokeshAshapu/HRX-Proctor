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
  Monitor,
  AlertTriangle,
  Wifi,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import api from '@/lib/api';

const VIRTUAL_CAM_REGEX = /obs|virtual|manycam|snap camera|xsplit|droidcam|iriun|epoccam|splitcam/i;

export default function SystemCheckPage() {
  const params = useParams();
  const router = useRouter();
  const examId = String(params?.id || '');

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [exam, setExam] = useState<any>(null);
  const [cameraOk, setCameraOk] = useState(false);
  const [micOk, setMicOk] = useState(false);
  const [displayOk, setDisplayOk] = useState(true);
  const [virtualCamLabel, setVirtualCamLabel] = useState<string | null>(null);
  const [networkOk, setNetworkOk] = useState<boolean | null>(null);
  const [networkInfo, setNetworkInfo] = useState<string>('Not tested');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const measureNetworkSpeed = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setNetworkOk(false);
      setNetworkInfo('Offline');
      return false;
    }
    try {
      const t0 = performance.now();
      const res = await fetch(`/images/hrxam-logo.png?ping=${Date.now()}`, { cache: 'no-store' });
      const buf = await res.arrayBuffer();
      const elapsedSec = Math.max((performance.now() - t0) / 1000, 0.001);
      const latencyMs = Math.round(elapsedSec * 1000);
      const measuredMbps = (buf.byteLength * 8) / (elapsedSec * 1_000_000);
      const reportedDownlink = Number((navigator as any)?.connection?.downlink || 0);
      const displayMbps = reportedDownlink > 0 ? reportedDownlink : Math.min(measuredMbps, 15);

      const ok = res.ok && latencyMs < 2000 && displayMbps >= 0.25;
      setNetworkOk(ok);
      setNetworkInfo(
        ok
          ? `${displayMbps.toFixed(1)} Mbps • ${latencyMs} ms`
          : `Unstable / Slow (${displayMbps.toFixed(2)} Mbps • ${latencyMs} ms)`
      );
      return ok;
    } catch {
      setNetworkOk(false);
      setNetworkInfo('Connection failed');
      return false;
    }
  };

  useEffect(() => {
    const checkDisplay = () => {
      const extended = typeof window !== 'undefined' && Boolean((window.screen as any)?.isExtended);
      setDisplayOk(!extended);
    };
    const onOffline = () => {
      setNetworkOk(false);
      setNetworkInfo('Offline');
    };
    checkDisplay();
    measureNetworkSpeed();
    const screenObj = typeof window !== 'undefined' ? (window.screen as any) : null;
    screenObj?.addEventListener?.('change', checkDisplay);
    window.addEventListener('offline', onOffline);

    if (examId) {
      api
        .get(`/candidate/exams/${examId}`)
        .then((res) => setExam(res.data.exam))
        .catch((err) => setError(err?.response?.data?.message || 'Failed to load exam details.'));
    }

    return () => {
      screenObj?.removeEventListener?.('change', checkDisplay);
      window.removeEventListener('offline', onOffline);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [examId]);

  const runDeviceCheck = async () => {
    setChecking(true);
    setError(null);
    setVirtualCamLabel(null);
    const extended = typeof window !== 'undefined' && Boolean((window.screen as any)?.isExtended);
    setDisplayOk(!extended);
    await measureNetworkSpeed();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      if (streamRef.current && streamRef.current !== stream) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      const videoTrack = stream.getVideoTracks()[0];
      const audioTrack = stream.getAudioTracks()[0];
      const trackLabel = videoTrack?.label || '';
      if (VIRTUAL_CAM_REGEX.test(trackLabel)) {
        setVirtualCamLabel(trackLabel);
      }
      videoTrack?.addEventListener('ended', () => setCameraOk(false));
      audioTrack?.addEventListener('ended', () => setMicOk(false));
      setCameraOk(Boolean(videoTrack && videoTrack.readyState === 'live'));
      setMicOk(Boolean(audioTrack && audioTrack.readyState === 'live'));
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

  const canProceed = cameraOk && micOk && displayOk && !virtualCamLabel && networkOk === true;

  const handleProceed = () => {
    if (!canProceed) return;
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
              <p className="text-xs font-bold uppercase tracking-wider text-[#0072B1]">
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
            <ShieldCheck className="w-8 h-8 text-[#0072B1] shrink-0" />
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

              <div
                className={`p-3.5 rounded-xl border flex items-center justify-between ${
                  displayOk
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Monitor className="w-4 h-4" />
                  <span className="text-sm font-semibold">Single Display</span>
                </div>
                {displayOk ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <span className="text-xs font-bold text-rose-700">External monitor detected</span>
                )}
              </div>

              <div
                className={`p-3.5 rounded-xl border flex items-center justify-between ${
                  networkOk === true
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : networkOk === false
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Wifi className="w-4 h-4" />
                  <span className="text-sm font-semibold">Network Speed</span>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    networkOk === true
                      ? 'text-emerald-700'
                      : networkOk === false
                        ? 'text-rose-700'
                        : 'text-neutral-500'
                  }`}
                >
                  {networkInfo}
                </span>
              </div>

              {virtualCamLabel && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>
                    Virtual camera detected ({virtualCamLabel}). Please switch to a physical webcam and re-test.
                  </span>
                </div>
              )}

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
              {!displayOk
                ? 'Disconnect any external or secondary monitor before proceeding.'
                : virtualCamLabel
                  ? 'Virtual cameras are not permitted during proctored exams.'
                  : networkOk === false
                    ? 'A stable internet connection (>= 0.5 Mbps) is required before proceeding.'
                    : !cameraOk || !micOk
                      ? 'Allow camera & microphone permissions above to continue.'
                      : 'All hardware & network checks passed. You are ready for the waiting room.'}
            </p>
            <button
              type="button"
              onClick={handleProceed}
              disabled={!canProceed}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0072B1] hover:bg-[#005A8D] text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
