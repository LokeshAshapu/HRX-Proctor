'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Clock,
  Flag,
  CheckCircle2,
  AlertCircle,
  Send,
  ChevronLeft,
  ChevronRight,
  Camera,
  Mic,
  Maximize2,
  AlertTriangle,
  ShieldAlert,
  Check,
  Play,
  Terminal,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import CodeSandboxEditor, { CODING_TEMPLATES, CodingLanguage } from '@/components/CodeSandboxEditor';
import io from 'socket.io-client';
import { getSocketURL } from '@/lib/socket';
import api from '@/lib/api';

interface ProctoringNotice {
  id: string;
  type: string;
  reason: string;
  timestamp: string;
  capturedImage: boolean;
}

const PROHIBITED_OBJECT_RULES: Record<
  string,
  { minScore: number; type: string; severity: 'HIGH' | 'CRITICAL' }
> = {
  'cell phone': { minScore: 0.28, type: 'MOBILE_PHONE_DETECTED', severity: 'CRITICAL' },
  remote: { minScore: 0.30, type: 'ELECTRONIC_DEVICE_DETECTED', severity: 'CRITICAL' },
  laptop: { minScore: 0.38, type: 'ELECTRONIC_DEVICE_DETECTED', severity: 'CRITICAL' },
  tv: { minScore: 0.38, type: 'ELECTRONIC_DEVICE_DETECTED', severity: 'CRITICAL' },
  book: { minScore: 0.42, type: 'PROHIBITED_OBJECT', severity: 'HIGH' },
};

export default function ExamAttemptPage() {
  const params = useParams();
  const router = useRouter();
  const examId = String(params?.id || '');
  const attemptId = String(params?.attemptId || '');

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastViolationAtRef = useRef<Record<string, number>>({});
  const wasFullscreenRef = useRef(false);
  const saveDebounceRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const [exam, setExam] = useState<any>(null);
  const [questions, setQuestions] = useState<any[]>([]);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [streamReady, setStreamReady] = useState(false);
  const [aiActive, setAiActive] = useState(false);
  const [activeToast, setActiveToast] = useState<ProctoringNotice | null>(null);
  const [proctorWarning, setProctorWarning] = useState<{ message: string; timestamp: string } | null>(null);
  const [notices, setNotices] = useState<ProctoringNotice[]>([]);
  const [runningCode, setRunningCode] = useState(false);
  const [codeRunResults, setCodeRunResults] = useState<Record<string, any>>({});

  const captureSnapshot = useCallback((): string => {
    try {
      const video = videoRef.current;
      if (!video || video.videoWidth === 0) return '';
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.7);
    } catch {
      return '';
    }
  }, []);

  const reportViolation = useCallback(
    async (
      type: string,
      severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
      reason: string,
      source: 'BROWSER' | 'AI' | 'SYSTEM' = 'BROWSER',
      cooldownMs = 8000
    ) => {
      if (!attemptId || submitting) return;
      const now = Date.now();
      const last = lastViolationAtRef.current[type] || 0;
      if (now - last < cooldownMs) return;
      lastViolationAtRef.current[type] = now;

      const screenshot = captureSnapshot();
      const notice: ProctoringNotice = {
        id: `${type}_${now}`,
        type,
        reason,
        timestamp: new Date().toLocaleTimeString(),
        capturedImage: Boolean(screenshot),
      };

      // Always inform the candidate clearly without ending the exam
      setActiveToast(notice);
      setNotices((prev) => [notice, ...prev].slice(0, 15));

      try {
        await api.post(`/candidate/attempts/${attemptId}/violations`, {
          type,
          severity,
          source,
          description: reason,
          screenshot,
        });
      } catch {
        // Non-blocking: exam continues even if network hiccups
      }
    },
    [attemptId, captureSnapshot, submitting]
  );

  // Live Proctor-to-Candidate Socket.IO connection
  useEffect(() => {
    if (!attemptId) return;
    let socket: any = null;
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : '';
      if (!token) return;
      socket = io(getSocketURL(), {
        auth: { token },
        transports: ['polling', 'websocket'],
        reconnectionAttempts: 5,
      });
      socket.on('proctor:warning', (data: { message?: string; timestamp?: string }) => {
        const msgText = String(data?.message || '').trim();
        if (!msgText) return;
        const ts = data.timestamp ? new Date(data.timestamp).toLocaleTimeString() : new Date().toLocaleTimeString();
        setProctorWarning({ message: msgText, timestamp: ts });
        setNotices((prev) => [
          {
            id: `PROCTOR_${Date.now()}`,
            type: 'LIVE_PROCTOR_WARNING',
            reason: msgText,
            timestamp: ts,
            capturedImage: false,
          },
          ...prev,
        ].slice(0, 15));
      });
    } catch {}
    return () => {
      socket?.disconnect?.();
    };
  }, [attemptId]);

  // Auto-hide toast after 6 seconds
  useEffect(() => {
    if (!activeToast) return;
    const t = setTimeout(() => setActiveToast(null), 6000);
    return () => clearTimeout(t);
  }, [activeToast]);

  const enterFullscreen = useCallback(async () => {
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Browser may require explicit user click
    }
  }, []);

  const handleSubmit = useCallback(
    async (auto = false) => {
      if (submitting) return;
      setSubmitting(true);
      try {
        await api.post(`/candidate/attempts/${attemptId}/submit`, {
          reason: auto ? 'Timer expired' : 'Candidate submitted',
        });
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }
        if (audioCtxRef.current) {
          audioCtxRef.current.close().catch(() => {});
        }
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        try {
          sessionStorage.setItem(
            'just_submitted_exam',
            JSON.stringify({ examTitle: exam?.title || 'Your Examination' })
          );
        } catch {}
        router.replace(`/candidate/exams/${examId}/result/${attemptId}`);
      } catch (err: any) {
        setError(err?.response?.data?.message || 'Failed to submit examination.');
        setSubmitting(false);
      }
    },
    [attemptId, exam?.title, examId, router, submitting]
  );

  // Initialize exam, media (camera + mic), and attempt fullscreen
  useEffect(() => {
    if (!attemptId) return;
    let active = true;

    async function init() {
      try {
        const res = await api.get(`/candidate/attempts/${attemptId}`);
        if (!active) return;
        setExam(res.data.exam);
        setQuestions(res.data.questions || []);

        const ansMap: Record<string, any> = {};
        const flagMap: Record<string, boolean> = {};
        (res.data.answers || []).forEach((a: any) => {
          ansMap[String(a.questionId)] = a.selectedAnswer;
          if (a.isMarkedForReview) flagMap[String(a.questionId)] = true;
        });
        setAnswers(ansMap);
        setFlagged(flagMap);

        const timerRes = await api.post(`/candidate/attempts/${attemptId}/start-timer`);
        const expiresAt = timerRes.data?.expiresAt ? new Date(timerRes.data.expiresAt).getTime() : null;
        if (expiresAt) {
          setSecondsLeft(Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)));
        } else {
          setSecondsLeft((res.data.exam?.duration || 60) * 60);
        }
      } catch (err: any) {
        setError(err?.response?.data?.message || 'Failed to load exam session.');
      } finally {
        if (active) setLoading(false);
      }
    }

    init();
    enterFullscreen();

    // Request both video and audio for AI vision + external voice monitoring
    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: true })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        setStreamReady(true);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        if (stream.getAudioTracks().length > 0) setMicActive(true);
      })
      .catch(() => {
        // Fallback to video-only if mic denied
        navigator.mediaDevices
          ?.getUserMedia({ video: true, audio: false })
          .then((stream) => {
            if (!active) {
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            streamRef.current = stream;
            setStreamReady(true);
            if (videoRef.current) {
              videoRef.current.srcObject = stream;
              videoRef.current.play().catch(() => {});
            }
          })
          .catch(() => {});
      });

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [attemptId, enterFullscreen]);

  // Attach media stream once the exam UI (<video ref={videoRef}>) mounts after loading finishes
  useEffect(() => {
    if (loading || !streamReady) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (video && stream && video.srcObject !== stream) {
      video.srcObject = stream;
      video.play().catch(() => {});
    }
    const videoTrack = stream?.getVideoTracks?.()[0];
    const onTrackEnded = () => {
      setStreamReady(false);
      if (!submitting) {
        reportViolation(
          'PROCTOR_CAMERA_INTERRUPTED',
          'CRITICAL',
          'Webcam stream was disconnected or interrupted during the exam.',
          'SYSTEM',
          10000
        );
      }
    };
    videoTrack?.addEventListener('ended', onTrackEnded);
    return () => {
      videoTrack?.removeEventListener('ended', onTrackEnded);
    };
  }, [loading, reportViolation, streamReady, submitting]);

  // Countdown timer — exam ONLY ends on timer expiry or manual submit
  useEffect(() => {
    if (secondsLeft === null) return;
    if (secondsLeft <= 0) {
      handleSubmit(true);
      return;
    }
    const id = setInterval(() => {
      setSecondsLeft((s) => (s !== null && s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [secondsLeft, handleSubmit]);

  // Fullscreen state + exit violation listener
  useEffect(() => {
    const syncFs = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (fs) {
        wasFullscreenRef.current = true;
      } else if (wasFullscreenRef.current && !loading && !submitting) {
        reportViolation(
          'FULLSCREEN_EXIT',
          'HIGH',
          'Exited fullscreen examination mode during the active test.',
          'BROWSER',
          6000
        );
      }
    };
    syncFs();
    document.addEventListener('fullscreenchange', syncFs);
    return () => document.removeEventListener('fullscreenchange', syncFs);
  }, [loading, reportViolation, submitting]);

  // Tab-switch, window-blur, and copy/paste monitoring
  useEffect(() => {
    if (!attemptId || loading) return;
    const onVisibilityChange = () => {
      if (document.hidden) {
        reportViolation(
          'TAB_SWITCH',
          'HIGH',
          'Switched browser tab or minimized the examination window.',
          'BROWSER',
          6000
        );
      }
    };
    const onBlur = () => {
      reportViolation(
        'WINDOW_FOCUS_LOST',
        'HIGH',
        'Examination window lost focus to an external application or dialog.',
        'BROWSER',
        8000
      );
    };
    const onCopyOrPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      reportViolation(
        'COPY_PASTE_ATTEMPT',
        'MEDIUM',
        `Attempted ${e.type} action during the examination.`,
        'BROWSER',
        6000
      );
    };
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      reportViolation(
        'COPY_PASTE_ATTEMPT',
        'LOW',
        'Right-click context menu is disabled during the examination.',
        'BROWSER',
        8000
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key?.toLowerCase();
      const isDevTools =
        key === 'f12' ||
        key === 'printscreen' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
        ((e.ctrlKey || e.metaKey) && key === 'u');
      if (isDevTools) {
        e.preventDefault();
        reportViolation(
          'DEVTOOLS_ATTEMPT',
          'HIGH',
          `Prohibited shortcut or capture key (${e.key}) pressed during the examination.`,
          'BROWSER',
          8000
        );
      }
    };
    const checkMultiDisplay = () => {
      if (typeof window !== 'undefined' && (window.screen as any)?.isExtended) {
        reportViolation(
          'UNAUTHORIZED_DEVICE',
          'CRITICAL',
          'Extended or secondary display monitor detected during the examination.',
          'SYSTEM',
          20000
        );
      }
    };
    checkMultiDisplay();
    const screenObj = typeof window !== 'undefined' ? (window.screen as any) : null;
    screenObj?.addEventListener?.('change', checkMultiDisplay);

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    document.addEventListener('copy', onCopyOrPaste);
    document.addEventListener('paste', onCopyOrPaste);
    document.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      screenObj?.removeEventListener?.('change', checkMultiDisplay);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('copy', onCopyOrPaste);
      document.removeEventListener('paste', onCopyOrPaste);
      document.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [attemptId, loading, reportViolation]);

  // Continuous external voice & suspicious audio monitoring
  useEffect(() => {
    if (!micActive || !streamRef.current || loading) return;
    let intervalId: any;
    let resumeAudio: (() => void) | null = null;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      resumeAudio = () => {
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
      };
      window.addEventListener('pointerdown', resumeAudio, { once: true });
      window.addEventListener('keydown', resumeAudio, { once: true });
      const src = ctx.createMediaStreamSource(streamRef.current);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      let consecutiveLoudSamples = 0;

      intervalId = setInterval(() => {
        analyser.getByteFrequencyData(data);
        // Average amplitude across voice frequency bins
        let sum = 0;
        const binLimit = Math.min(data.length, 64);
        for (let i = 2; i < binLimit; i++) sum += data[i];
        const avg = sum / (binLimit - 2);

        if (avg > 38) {
          consecutiveLoudSamples += 1;
          if (consecutiveLoudSamples >= 2) {
            consecutiveLoudSamples = 0;
            reportViolation(
              'VOICE_DETECTED',
              'HIGH',
              'External voice or suspicious background audio detected by microphone.',
              'AI',
              10000
            );
          }
        } else {
          consecutiveLoudSamples = 0;
        }
      }, 600);
    } catch {
      // Ignore if AudioContext is unavailable
    }
    return () => {
      if (intervalId) clearInterval(intervalId);
      if (resumeAudio) {
        window.removeEventListener('pointerdown', resumeAudio);
        window.removeEventListener('keydown', resumeAudio);
      }
    };
  }, [loading, micActive, reportViolation]);

  // Continuous AI Mobile / Electronic Device & Face Sensing (@mediapipe/tasks-vision)
  useEffect(() => {
    if (loading || !attemptId) return;
    let cancelled = false;
    let timerId: any;
    let objectDetector: any = null;
    let faceDetector: any = null;

    async function setupAiProctoring() {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.1.0/wasm'
        );
        if (cancelled) return;

        const [objDet, faceDet] = await Promise.all([
          vision.ObjectDetector.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite',
              delegate: 'GPU',
            },
            scoreThreshold: 0.28,
            maxResults: 8,
            runningMode: 'VIDEO',
          }).catch(() =>
            vision.ObjectDetector.createFromOptions(fileset, {
              baseOptions: {
                modelAssetPath:
                  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite',
                delegate: 'CPU',
              },
              scoreThreshold: 0.28,
              maxResults: 8,
              runningMode: 'VIDEO',
            }).catch(() => null)
          ),
          vision.FaceDetector.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
          }).catch(() =>
            vision.FaceDetector.createFromOptions(fileset, {
              baseOptions: {
                modelAssetPath:
                  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
                delegate: 'CPU',
              },
              runningMode: 'VIDEO',
            }).catch(() => null)
          ),
        ]);

        if (cancelled) {
          objDet?.close?.();
          faceDet?.close?.();
          return;
        }

        objectDetector = objDet;
        faceDetector = faceDet;
        if (objectDetector || faceDetector) setAiActive(true);
        let consecutiveLookAway = 0;

        timerId = setInterval(() => {
          const video = videoRef.current;
          if (!video || video.readyState < 2 || video.videoWidth === 0) return;
          const nowMs = performance.now();

          if (objectDetector) {
            try {
              const objRes = objectDetector.detectForVideo(video, nowMs);
              const detections = objRes?.detections || [];
              for (const det of detections) {
                const cat = det.categories?.[0];
                const label = String(cat?.categoryName || '').toLowerCase();
                const rawScore = Number(cat?.score || 0);
                const score = Math.round(rawScore * 100);
                const rule = PROHIBITED_OBJECT_RULES[label];
                if (rule && rawScore >= rule.minScore) {
                  reportViolation(
                    rule.type,
                    rule.severity,
                    `Prohibited electronic device or item detected (${label}, ${score}% confidence).`,
                    'AI',
                    7000
                  );
                  break;
                }
              }
            } catch {}
          }

          if (faceDetector) {
            try {
              const faceRes = faceDetector.detectForVideo(video, nowMs);
              const faces = faceRes?.detections || [];
              if (faces.length === 0) {
                consecutiveLookAway = 0;
                reportViolation(
                  'NO_FACE_DETECTED',
                  'HIGH',
                  'Candidate face is not visible in the webcam frame.',
                  'AI',
                  10000
                );
              } else if (faces.length > 1) {
                consecutiveLookAway = 0;
                reportViolation(
                  'MULTIPLE_FACES',
                  'CRITICAL',
                  `${faces.length} faces detected in the webcam frame.`,
                  'AI',
                  8000
                );
              } else {
                const kps = faces[0]?.keypoints;
                if (kps && kps.length >= 3) {
                  const eyeMidX = (kps[0].x + kps[1].x) / 2;
                  const eyeDist = Math.abs(kps[1].x - kps[0].x);
                  const yawRatio = eyeDist > 0.01 ? Math.abs(kps[2].x - eyeMidX) / eyeDist : 0;
                  if (yawRatio > 0.45) {
                    consecutiveLookAway += 1;
                    if (consecutiveLookAway >= 2) {
                      consecutiveLookAway = 0;
                      reportViolation(
                        'LOOKING_AWAY',
                        'HIGH',
                        'Candidate repeatedly turned head or looked away from the examination screen.',
                        'AI',
                        10000
                      );
                    }
                  } else {
                    consecutiveLookAway = 0;
                  }
                }
              }
            } catch {}
          }
        }, 1500);
      } catch (err) {
        console.warn('[ProctorAI] Vision model initialization failed:', err);
      }
    }

    setupAiProctoring();

    return () => {
      cancelled = true;
      if (timerId) clearInterval(timerId);
      objectDetector?.close?.();
      faceDetector?.close?.();
    };
  }, [attemptId, loading, reportViolation]);

  const saveAnswer = async (questionId: string, value: any, markReview?: boolean, debounceMs = 0) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    if (markReview !== undefined) {
      setFlagged((prev) => ({ ...prev, [questionId]: markReview }));
    }
    const persist = async () => {
      try {
        await api.post(`/candidate/attempts/${attemptId}/answers`, {
          questionId,
          answerValue: value,
          isMarkedForReview: markReview ?? flagged[questionId] ?? false,
        });
      } catch {}
    };
    if (saveDebounceRef.current[questionId]) {
      clearTimeout(saveDebounceRef.current[questionId]);
    }
    if (debounceMs > 0) {
      saveDebounceRef.current[questionId] = setTimeout(persist, debounceMs);
    } else {
      await persist();
    }
  };

  const handleRunCode = async (questionId: string, language: string, code: string) => {
    setRunningCode(true);
    try {
      const res = await api.post(`/candidate/attempts/${attemptId}/run-code`, {
        questionId,
        language,
        code,
      });
      setCodeRunResults((prev) => ({ ...prev, [questionId]: res.data }));
    } catch (err: any) {
      setCodeRunResults((prev) => ({
        ...prev,
        [questionId]: {
          passed: 0,
          total: 0,
          error: err?.response?.data?.message || 'Failed to execute code.',
        },
      }));
    } finally {
      setRunningCode(false);
    }
  };

  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-neutral-200 border-t-neutral-950 rounded-full animate-spin" />
      </div>
    );
  }

  const currentQ = questions[currentIdx];
  const currentQId = currentQ ? String(currentQ._id || currentQ.id) : '';
  const answeredCount = questions.filter((q) => {
    const qId = String(q._id || q.id);
    const val = answers[qId];
    return val !== undefined && val !== '' && (!Array.isArray(val) || val.length > 0);
  }).length;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col font-sans text-neutral-950">
      {/* Clean White Top Header matching reference */}
      <header className="bg-white border-b border-neutral-200/80 px-4 sm:px-8 h-18 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-3.5 min-w-0">
          <BrandLogo size="sm" variant="dark" />
          <span className="hidden sm:inline-block h-5 w-px bg-neutral-200" />
          <span className="text-sm font-medium text-neutral-500 truncate hidden sm:inline">
            {exam?.title || 'Examination'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {!isFullscreen && (
            <button
              type="button"
              onClick={enterFullscreen}
              className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Enter Fullscreen
            </button>
          )}

          {/* Unified Leave/Submit + Timer Pill */}
          <div className="flex items-center gap-3 bg-white border border-neutral-200 rounded-2xl px-2.5 py-1.5 shadow-2xs">
            <button
              type="button"
              onClick={() => handleSubmit(false)}
              disabled={submitting}
              className="flex items-center gap-2 pr-3 border-r border-neutral-200 text-left group cursor-pointer disabled:opacity-60"
            >
              <span className="w-8 h-8 rounded-full bg-rose-500 group-hover:bg-rose-600 text-white flex items-center justify-center shrink-0 transition-colors">
                <Send className="w-3.5 h-3.5" />
              </span>
              <span className="hidden sm:block leading-tight">
                <span className="block text-xs font-bold text-neutral-900">
                  {submitting ? 'Submitting...' : 'Submit Exam'}
                </span>
                <span className="block text-[10px] text-neutral-400">
                  Answers are auto-saved
                </span>
              </span>
            </button>

            {secondsLeft !== null && (
              <div className="flex items-center gap-2 pl-1">
                <span
                  className={`font-mono text-sm font-extrabold tabular-nums ${
                    secondsLeft < 120
                      ? 'text-rose-600 animate-pulse'
                      : secondsLeft < 600
                        ? 'text-amber-700'
                        : 'text-neutral-950'
                  }`}
                >
                  {formatTime(secondsLeft)}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full border text-[10px] font-bold ${
                    secondsLeft < 120
                      ? 'bg-rose-50 text-rose-700 border-rose-300 animate-pulse'
                      : secondsLeft < 600
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {secondsLeft < 120 ? 'Final 2 Min' : secondsLeft < 600 ? '< 10 Min Left' : 'Time Left'}
                </span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Live Proctor-to-Candidate Warning Banner */}
      {proctorWarning && (
        <div className="bg-rose-600 text-white px-6 py-2.5 shadow-sm">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                <strong>Live Proctor Warning ({proctorWarning.timestamp}):</strong> {proctorWarning.message}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setProctorWarning(null)}
              className="font-bold underline shrink-0 cursor-pointer"
            >
              Acknowledge
            </button>
          </div>
        </div>
      )}

      {/* Non-blocking Candidate Proctoring Notification Banner */}
      {activeToast && (
        <div className="bg-amber-50 border-b border-amber-300 px-6 py-2.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 text-xs text-amber-950">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Proctoring Notice ({activeToast.type}):</strong> {activeToast.reason}{' '}
                {activeToast.capturedImage ? 'A snapshot image was captured for review.' : ''}{' '}
                <strong>Your exam continues normally.</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveToast(null)}
              className="text-amber-800 font-bold hover:underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen Reminder Banner if blocked by browser */}
      {!isFullscreen && (
        <div className="bg-blue-50 border-b border-blue-200 text-blue-950 px-6 py-2 text-xs">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <span>
              <strong>Fullscreen Mode Required:</strong> Please click &quot;Enter Fullscreen&quot; to keep your exam in dedicated fullscreen mode.
            </span>
            <button
              type="button"
              onClick={enterFullscreen}
              className="px-3 py-1 rounded-lg bg-[#0072B1] hover:bg-[#0072B1] text-white font-bold cursor-pointer shrink-0"
            >
              Enter Fullscreen
            </button>
          </div>
        </div>
      )}

      {/* 3-Column Airy Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {error && (
          <div className="lg:col-span-12 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Left Rail: Exam Summary Card + Live Webcam Card */}
        <aside className="lg:col-span-3 space-y-5 order-2 lg:order-1">
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-4 shadow-xs space-y-4">
            <div className="h-24 rounded-xl bg-gradient-to-br from-[#EFF6FF] via-[#DBEAFE] to-[#BFDBFE] p-3 flex items-end justify-between border border-blue-100">
              <span className="px-2.5 py-1 rounded-full bg-white text-[11px] font-bold text-neutral-900 shadow-2xs">
                Active Test
              </span>
              <span className="w-7 h-7 rounded-full bg-white text-xs font-extrabold text-[#0072B1] flex items-center justify-center shadow-2xs">
                {answeredCount}
              </span>
            </div>

            <div>
              <h2 className="text-base font-extrabold text-neutral-950 leading-snug">
                {exam?.title || 'Assessment'}
              </h2>
              <p className="text-xs text-neutral-500 mt-1 line-clamp-2">
                {exam?.description || 'Complete all questions carefully while staying in fullscreen mode.'}
              </p>
            </div>

            <div className="space-y-2 pt-2 border-t border-neutral-100 text-xs text-neutral-600">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0072B1]" />
                <span className="font-semibold">{questions.length} Questions</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0072B1]" />
                <span className="font-semibold">{exam?.duration || 60} Minutes</span>
              </div>
            </div>
          </div>

          {/* Live Webcam Feed */}
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-3 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold text-neutral-600 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Live Camera Feed
              </span>
              {aiActive && (
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  AI Guard On
                </span>
              )}
            </div>
            <div className="aspect-video bg-neutral-950 rounded-xl overflow-hidden">
              <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
            </div>
          </div>
        </aside>

        {/* Center Question Stage */}
        <section className="lg:col-span-6 bg-white rounded-3xl border border-neutral-200/80 p-6 sm:p-9 shadow-xs flex flex-col justify-between min-h-[480px] order-1 lg:order-2">
          {!currentQ ? (
            <div className="text-center py-16">
              <p className="text-sm font-semibold text-neutral-700">No questions found for this examination.</p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-neutral-100 border border-neutral-200 text-xs font-bold text-neutral-700">
                  Question {String(currentIdx + 1).padStart(2, '0')} / {String(questions.length).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => saveAnswer(currentQId, answers[currentQId] ?? '', !flagged[currentQId])}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border cursor-pointer transition-colors ${
                    flagged[currentQId]
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-white border-neutral-200 text-neutral-500 hover:text-neutral-900'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  {flagged[currentQId] ? 'Flagged' : 'Mark for Review'}
                </button>
              </div>

              <h1 className="text-xl sm:text-2xl font-extrabold text-neutral-950 leading-snug">
                {currentQ.text}
              </h1>

              {Array.isArray(currentQ.options) && currentQ.options.length > 0 ? (
                <div className="space-y-3 pt-1">
                  <p className="text-xs font-semibold text-neutral-500">
                    {currentQ.type === 'MULTIPLE_CHOICE'
                      ? 'Multiple Answer Question (MAQ) — Select all that apply'
                      : 'Multiple Choice Question (MCQ) — Select one option'}
                  </p>
                  {currentQ.options.map((opt: any) => {
                    const isMulti = currentQ.type === 'MULTIPLE_CHOICE';
                    const currentVal = answers[currentQId];
                    const selected = isMulti
                      ? Array.isArray(currentVal) && currentVal.includes(opt.id)
                      : String(currentVal ?? '') === String(opt.id);

                    const onSelect = () => {
                      if (isMulti) {
                        const arr = Array.isArray(currentVal) ? [...currentVal] : [];
                        const next = arr.includes(opt.id)
                          ? arr.filter((x) => x !== opt.id)
                          : [...arr, opt.id];
                        saveAnswer(currentQId, next);
                      } else {
                        saveAnswer(currentQId, opt.id);
                      }
                    };

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={onSelect}
                        className={`w-full text-left px-4 py-3.5 rounded-xl border transition-all flex items-center gap-3.5 cursor-pointer ${
                          selected
                            ? 'bg-[#EEF6FB]/50 border-[#0072B1] ring-1 ring-[#0072B1] text-neutral-950 font-semibold'
                            : 'bg-white hover:bg-neutral-50 text-neutral-700 border-neutral-200'
                        }`}
                      >
                        {isMulti ? (
                          <span
                            className={`w-4.5 h-4.5 rounded-md border-2 flex items-center justify-center shrink-0 ${
                              selected ? 'border-[#0072B1] bg-[#0072B1] text-white' : 'border-neutral-300'
                            }`}
                          >
                            {selected && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                        ) : (
                          <span
                            className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              selected ? 'border-[#0072B1]' : 'border-neutral-300'
                            }`}
                          >
                            {selected && <span className="w-2.5 h-2.5 rounded-full bg-[#0072B1]" />}
                          </span>
                        )}
                        <span className="text-sm">{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              ) : currentQ.type === 'CODING' ? (
                (() => {
                  const defaultLang = ['javascript', 'typescript', 'python', 'java', 'c', 'cpp'].includes(
                    String(currentQ.topic || '').toLowerCase()
                  )
                    ? String(currentQ.topic).toLowerCase()
                    : 'javascript';
                  const ansObj =
                    typeof answers[currentQId] === 'object' && answers[currentQId] !== null
                      ? answers[currentQId]
                      : {
                          language: defaultLang,
                          code:
                            typeof answers[currentQId] === 'string' && answers[currentQId]
                              ? answers[currentQId]
                              : currentQ.explanation || CODING_TEMPLATES[defaultLang as CodingLanguage] || '',
                        };
                  const runRes = codeRunResults[currentQId];
                  const activeLang = (
                    ['javascript', 'typescript', 'python', 'java', 'c', 'cpp'].includes(
                      String(ansObj.language || '').toLowerCase()
                    )
                      ? String(ansObj.language).toLowerCase()
                      : 'javascript'
                  ) as CodingLanguage;
                  return (
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Terminal className="w-4 h-4 text-[#0072B1]" />
                          <span className="text-xs font-bold text-neutral-700">Language:</span>
                          <select
                            value={activeLang}
                            onChange={(e) => {
                              const nextLang = e.target.value as CodingLanguage;
                              const currentCode = String(ansObj.code || '');
                              const isDefaultOrEmpty =
                                !currentCode.trim() ||
                                Object.values(CODING_TEMPLATES).some((t) => t.trim() === currentCode.trim());
                              const nextCode = isDefaultOrEmpty ? CODING_TEMPLATES[nextLang] : currentCode;
                              saveAnswer(
                                currentQId,
                                { language: nextLang, code: nextCode },
                                undefined,
                                200
                              );
                            }}
                            className="px-2.5 py-1 text-xs font-semibold border border-neutral-200 rounded-lg bg-white text-neutral-900"
                          >
                            <option value="javascript">JavaScript (Node.js)</option>
                            <option value="typescript">TypeScript</option>
                            <option value="python">Python 3</option>
                            <option value="java">Java (JDK 17)</option>
                            <option value="c">C (GCC)</option>
                            <option value="cpp">C++ (G++)</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          disabled={runningCode}
                          onClick={() =>
                            handleRunCode(currentQId, activeLang, ansObj.code || '')
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0072B1] hover:bg-[#005A8D] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <Play className="w-3.5 h-3.5" />
                          {runningCode ? 'Running...' : 'Run Code'}
                        </button>
                      </div>

                      <CodeSandboxEditor
                        language={activeLang}
                        value={ansObj.code ?? ''}
                        height="340px"
                        onChange={(val) =>
                          saveAnswer(
                            currentQId,
                            { language: activeLang, code: val },
                            undefined,
                            500
                          )
                        }
                      />

                      {runRes && (
                        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 space-y-2">
                          {runRes.error ? (
                            <p className="text-xs font-semibold text-rose-700">{runRes.error}</p>
                          ) : (
                            <>
                              <div className="flex items-center justify-between text-xs font-bold">
                                <span
                                  className={
                                    runRes.passed === runRes.total ? 'text-emerald-700' : 'text-amber-700'
                                  }
                                >
                                  Test Cases Passed: {runRes.passed} / {runRes.total}
                                </span>
                                {runRes.logicCheck && !runRes.logicCheck.ok && (
                                  <span className="text-rose-600">
                                    Missing required logic: {runRes.logicCheck.missing.join(', ')}
                                  </span>
                                )}
                              </div>
                              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                                {(runRes.results || []).map((tc: any) => (
                                  <div
                                    key={tc.index}
                                    className={`p-2 rounded-lg border text-[11px] font-mono ${
                                      tc.passed
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                        : 'bg-rose-50 border-rose-200 text-rose-900'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between font-bold">
                                      <span>
                                        Case #{tc.index}: {tc.passed ? 'PASSED' : 'FAILED'}
                                      </span>
                                      <span>{tc.timeMs} ms</span>
                                    </div>
                                    {!tc.passed && (
                                      <div className="mt-1 text-[10px] space-y-0.5">
                                        {tc.error ? (
                                          <p>Error: {tc.error}</p>
                                        ) : (
                                          <p>
                                            Expected: {tc.expectedOutput} | Got: {tc.actualOutput || '(empty)'}
                                          </p>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : currentQ.type === 'LONG_TEXT' ? (
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-semibold text-neutral-500">
                    Text Answer (Paragraph) — Type your detailed response below
                  </p>
                  <textarea
                    rows={5}
                    value={answers[currentQId] ?? ''}
                    onChange={(e) => saveAnswer(currentQId, e.target.value, undefined, 450)}
                    placeholder="Type your detailed answer here..."
                    className="w-full px-4 py-3 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-950 focus:outline-none focus:border-[#0072B1] focus:ring-2 focus:ring-[#0072B1]/20"
                  />
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-semibold text-neutral-500">
                    {currentQ.type === 'NUMERIC' ? 'Numeric Answer' : 'Short Text Answer'} — Type your answer below
                  </p>
                  <input
                    type="text"
                    inputMode={currentQ.type === 'NUMERIC' ? 'decimal' : 'text'}
                    value={answers[currentQId] ?? ''}
                    onChange={(e) => saveAnswer(currentQId, e.target.value, undefined, 450)}
                    placeholder={currentQ.type === 'NUMERIC' ? 'Enter a numeric value...' : 'Type your answer here...'}
                    className="w-full px-4 py-3 text-sm border border-neutral-200 rounded-xl bg-white text-neutral-950 focus:outline-none focus:border-[#0072B1] focus:ring-2 focus:ring-[#0072B1]/20"
                  />
                </div>
              )}
            </div>
          )}

          {/* Action Buttons matching reference */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-8 mt-8 border-t border-neutral-100">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold text-neutral-500 hover:text-neutral-900 disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>

            <div className="flex items-center gap-2.5 ml-auto">
              {currentIdx < questions.length - 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                    className="px-5 py-2.5 rounded-xl bg-[#0B2533] hover:bg-[#13384c] text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Save &amp; Continue
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                    className="px-5 py-2.5 rounded-xl bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-300 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Skip for now
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSubmit(false)}
                  disabled={submitting}
                  className="px-6 py-2.5 rounded-xl bg-[#0072B1] hover:bg-[#0072B1] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Finish & Submit'}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right Rail: Circular Sensor Icons + Overall Questions List + Proctoring Alerts */}
        <aside className="lg:col-span-3 space-y-5 order-3">
          {/* Circular Proctoring Sensor Badges */}
          <div className="flex lg:flex-col items-center lg:items-end justify-center gap-3">
            <div
              className="relative w-11 h-11 rounded-full bg-white border border-neutral-200 shadow-xs flex items-center justify-center text-[#0072B1]"
              title="Webcam Proctoring Active"
            >
              <Camera className="w-5 h-5" />
              <span
                className={`absolute -bottom-0.5 -left-0.5 w-3 h-3 rounded-full border-2 border-white ${
                  streamReady ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
              />
            </div>
            <div
              className="relative w-11 h-11 rounded-full bg-white border border-neutral-200 shadow-xs flex items-center justify-center text-[#0072B1]"
              title={micActive ? 'Microphone Voice Guard Active' : 'Microphone Inactive'}
            >
              <Mic className="w-5 h-5" />
              <span
                className={`absolute -bottom-0.5 -left-0.5 w-3 h-3 rounded-full border-2 border-white ${
                  micActive ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
            </div>
            <div
              className="relative w-11 h-11 rounded-full bg-white border border-neutral-200 shadow-xs flex items-center justify-center text-[#0072B1]"
              title={isFullscreen ? 'Fullscreen Guard Active' : 'Fullscreen Required'}
            >
              <Maximize2 className="w-4.5 h-4.5" />
              <span
                className={`absolute -bottom-0.5 -left-0.5 w-3 h-3 rounded-full border-2 border-white ${
                  isFullscreen ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
              />
            </div>
          </div>

          {/* Overall Questions List Card */}
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-neutral-900">Overall Questions</h3>
              <span className="px-2 py-0.5 rounded-md bg-neutral-100 text-[11px] font-bold text-neutral-700">
                {questions.length}
              </span>
            </div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {questions.map((q, idx) => {
                const qId = String(q._id || q.id);
                const isAnswered =
                  answers[qId] !== undefined &&
                  answers[qId] !== '' &&
                  (!Array.isArray(answers[qId]) || answers[qId].length > 0);
                const isCurrent = idx === currentIdx;
                return (
                  <button
                    key={qId}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                      isCurrent
                        ? 'bg-blue-50/70 border-blue-200'
                        : 'bg-white border-transparent hover:bg-neutral-50'
                    }`}
                  >
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        isAnswered
                          ? 'text-[#0B2533]'
                          : isCurrent
                          ? 'text-[#0072B1]'
                          : 'text-neutral-300'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-neutral-900">
                        Question {String(idx + 1).padStart(2, '0')}
                      </p>
                      <p className="text-[11px] text-neutral-400 truncate">{q.text}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Transparent Proctoring Event Log */}
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-4 shadow-xs space-y-2.5">
            <h3 className="text-xs font-extrabold text-neutral-900 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
              Proctoring Alerts ({notices.length})
            </h3>
            {notices.length === 0 ? (
              <p className="text-[11px] text-neutral-500 leading-relaxed">
                No violations detected. Stay in fullscreen and keep your face visible.
              </p>
            ) : (
              <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                {notices.map((n) => (
                  <div
                    key={n.id}
                    className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 text-[11px] text-amber-950 space-y-0.5"
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>{n.type}</span>
                      <span className="text-amber-700">{n.timestamp}</span>
                    </div>
                    <p className="text-amber-900">{n.reason}</p>
                    {n.capturedImage && (
                      <p className="text-[10px] font-semibold text-amber-700">
                        Snapshot captured • Exam continues
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
