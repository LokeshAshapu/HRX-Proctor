'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Camera,
  ShieldCheck,
  MonitorCheck,
  FileSpreadsheet,
  Quote,
  UserCheck,
  Eye,
  MonitorPlay,
  HelpCircle,
  Wifi,
  ChevronDown,
  Send,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import api, { getBaseURL } from '@/lib/api';
import BrandLogo from '@/components/BrandLogo';

const TESTIMONIALS = [
  {
    name: 'Aisha Verma',
    role: 'Software Engineering Candidate',
    quote:
      'The fullscreen exam workspace is super clean and distraction-free. I completed my system check in seconds, saw my score immediately after submitting, and got my detailed summary in my inbox.',
  },
  {
    name: 'Rohan Kulkarni',
    role: 'Technical Assessment Coordinator',
    quote:
      'Bulk email onboarding and instant Excel ranking saved our hiring team hours. Every violation snapshot is timestamped clearly without interrupting genuine candidates.',
  },
  {
    name: 'Meera Nair',
    role: 'University Placement Officer',
    quote:
      'Students find HRXam effortless to navigate, and our placement cell exports the ranked top-to-low .xlsx sheet in a single click.',
  },
];

const FAQS = [
  {
    q: 'How do candidates receive their login credentials?',
    a: 'Self-registration is disabled for security. Administrators bulk-invite candidate emails from the Admin Portal, and HRXam automatically generates strong passwords and emails each candidate their login details.',
  },
  {
    q: 'What happens if a phone, extra person, or voice is detected?',
    a: 'HRXam captures a webcam snapshot, logs the exact reason for administrator review, and shows a clear notice to the candidate without abruptly ending their exam.',
  },
  {
    q: 'When do candidates see their results?',
    a: 'Immediately after clicking Submit, candidates see their score, percentage, pass/fail status, and question-by-question breakdown — and receive the same summary via email.',
  },
  {
    q: 'How can administrators export ranked results?',
    a: 'In the Admin Results dashboard, click "Export Excel (Top -> Low)" to download an .xlsx workbook sorted automatically from the highest scorer (#1) down to the lowest.',
  },
];

export default function LandingPage() {
  const router = useRouter();
  const [quickEmail, setQuickEmail] = useState('');
  const [storyIdx, setStoryIdx] = useState(0);
  const [storyPaused, setStoryPaused] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [supportForm, setSupportForm] = useState({
    name: '',
    email: '',
    category: 'TECHNICAL',
    message: '',
  });
  const [supportSending, setSupportSending] = useState(false);
  const [supportSuccess, setSupportSuccess] = useState(false);
  const [supportError, setSupportError] = useState<string | null>(null);

  React.useEffect(() => {
    try {
      fetch(`${getBaseURL()}/health`, { method: 'GET' }).catch(() => {});
    } catch {}
  }, []);

  // Auto-advance testimonials smoothly (pauses on hover/focus)
  React.useEffect(() => {
    if (storyPaused) return;
    const id = setInterval(() => {
      setStoryIdx((i) => (i + 1) % TESTIMONIALS.length);
    }, 4500);
    return () => clearInterval(id);
  }, [storyPaused]);

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupportError(null);
    const name = supportForm.name.trim();
    const email = supportForm.email.trim();
    const message = supportForm.message.trim();

    if (!/^[a-zA-Z\s]{2,60}$/.test(name)) {
      setSupportError('Please enter your full name using letters and spaces only.');
      return;
    }
    if (!/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(email)) {
      setSupportError('Please enter a valid @gmail.com email address.');
      return;
    }
    if (message.length < 10) {
      setSupportError('Please describe your issue in at least 10 characters.');
      return;
    }

    setSupportSending(true);
    try {
      await api.post('/support', {
        name,
        email,
        category: supportForm.category,
        message,
      });
      setSupportSuccess(true);
      setSupportForm({ name: '', email: '', category: 'TECHNICAL', message: '' });
    } catch (err: any) {
      setSupportError(
        err?.response?.data?.message || 'Unable to send support request. Please try again.'
      );
    } finally {
      setSupportSending(false);
    }
  };

  const currentStory = TESTIMONIALS[storyIdx];

  return (
    <div className="min-h-screen flex flex-col font-sans bg-[#F8FAFC] text-[#0F172A] scroll-smooth">
      {/* Fixed Top Frosted Slate Navbar */}
      <header className="fixed top-0 inset-x-0 z-50 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 h-20 flex items-center justify-between">
          <Link href="/" className="hover:opacity-95 transition-opacity">
            <BrandLogo size="md" variant="dark" />
          </Link>

          <div className="flex items-center gap-5 sm:gap-7">
            <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-600">
              <Link href="#how-it-works" className="hover:text-[#4F46E5] transition-colors">
                How it works
              </Link>
              <Link href="#support" className="hover:text-[#4F46E5] transition-colors">
                Support
              </Link>
            </nav>

            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0F172A] hover:bg-[#4F46E5] text-white text-xs font-bold shadow-xs transition-colors"
            >
              <span>Login</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* 1. Full-Viewport Assessment Hero Section */}
      <section className="min-h-screen flex items-center pt-20 pb-12 px-6 bg-gradient-to-b from-[#F8FAFC] via-[#EEF2FF]/65 to-[#E2E8F0]/50 rounded-b-[48px] border-b border-slate-200 relative overflow-hidden">
        <div className="max-w-6xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[#0F172A] leading-[1.12]">
              Your Online <br />
              <span className="text-[#4F46E5]">Testing Partner</span>
            </h1>
            <p className="text-sm sm:text-base text-neutral-600 max-w-md leading-relaxed">
              Online exam system for all your testing needs — bulk email onboarding, AI proctoring, instant post-submission results, and ranked Excel exports.
            </p>

            {/* Working Quick Email Form -> navigates to /login with email prefilled */}
            <form
              action="/login"
              method="GET"
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = quickEmail.trim();
                router.push(trimmed ? `/login?email=${encodeURIComponent(trimmed)}` : '/login');
              }}
              className="pt-2 flex flex-wrap items-center gap-2 max-w-md"
            >
              <input
                type="email"
                name="email"
                value={quickEmail}
                onChange={(e) => setQuickEmail(e.target.value)}
                placeholder="Sign in with your invited email"
                aria-label="Invited email address"
                className="flex-1 min-w-[200px] bg-white border border-slate-200 rounded-md px-4 py-2.5 text-xs text-[#0F172A] placeholder:text-slate-500 shadow-2xs focus:outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20"
              />
              <button
                type="submit"
                className="px-6 py-2.5 rounded-md bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-bold shadow-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Go</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* Right Portrait + Floating Status Chips */}
          <div className="lg:col-span-6 flex justify-center lg:justify-end">
            <div className="relative w-full max-w-[440px]">
              <div className="mx-auto w-72 sm:w-80 h-80 sm:h-96 rounded-3xl overflow-hidden border-4 border-white shadow-xl bg-white">
                <img
                  src="/images/login-hero.jpg"
                  alt="Candidate in online exam"
                  className="w-full h-full object-cover object-center"
                />
              </div>

              <div className="hidden sm:flex items-center gap-2.5 absolute -left-4 top-12 bg-white rounded-xl px-3.5 py-2.5 shadow-lg border border-slate-200">
                <span className="w-7 h-7 rounded-lg bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center">
                  <Camera className="w-4 h-4" />
                </span>
                <div className="text-[11px] leading-tight">
                  <p className="font-extrabold text-neutral-900">AI Vision</p>
                  <p className="text-neutral-500">Live Proctoring</p>
                </div>
              </div>

              <div className="hidden sm:flex items-center gap-2.5 absolute -right-2 top-24 bg-white rounded-xl px-3.5 py-2.5 shadow-lg border border-emerald-100">
                <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
                <div className="text-[11px] leading-tight">
                  <p className="font-extrabold text-neutral-900">Instant Result</p>
                  <p className="text-neutral-500">Score + Email Sent</p>
                </div>
              </div>

              <div className="hidden sm:flex items-center gap-2.5 absolute -right-2 bottom-10 bg-white rounded-xl px-3.5 py-2.5 shadow-lg border border-slate-200">
                <span className="w-7 h-7 rounded-lg bg-slate-100 text-[#0F172A] flex items-center justify-center">
                  <FileSpreadsheet className="w-4 h-4" />
                </span>
                <div className="text-[11px] leading-tight">
                  <p className="font-extrabold text-neutral-900">Ranked .XLSX</p>
                  <p className="text-neutral-500">Top to Low Export</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. "Loved by 1000+ Students and Faculty" 3-Column Feature Grid */}
      <section className="py-20 px-6 bg-white">
        <div className="max-w-5xl mx-auto text-center">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A]">
            Loved by <span className="text-[#4F46E5]">1000+</span> Students and Faculty
          </h2>

          <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-10">
            <div className="flex flex-col items-center text-center space-y-3">
              <div className="w-20 h-20 rounded-2xl bg-[#EEF2FF] border border-indigo-100 text-[#4F46E5] flex items-center justify-center">
                <MonitorCheck className="w-9 h-9 stroke-[1.5]" />
              </div>
              <h3 className="text-base font-extrabold text-[#0F172A]">Easy to learn &amp; use</h3>
              <p className="text-xs text-slate-600 max-w-xs leading-relaxed">
                Clean fullscreen exam interface with simple navigation, auto-saved answers, and instant result breakdowns.
              </p>
            </div>

            <div className="flex flex-col items-center text-center space-y-3">
              <div className="w-20 h-20 rounded-2xl bg-[#ECFDF5] border border-emerald-200 text-[#059669] flex items-center justify-center">
                <Camera className="w-9 h-9 stroke-[1.5]" />
              </div>
              <h3 className="text-base font-extrabold text-[#0F172A]">AI Proctored Integrity</h3>
              <p className="text-xs text-slate-600 max-w-xs leading-relaxed">
                Detects mobile devices, multiple faces, and background speech with timestamped webcam snapshot proof.
              </p>
            </div>

            <div className="flex flex-col items-center text-center space-y-3">
              <div className="w-20 h-20 rounded-2xl bg-slate-100 border border-slate-200 text-[#0F172A] flex items-center justify-center">
                <ShieldCheck className="w-9 h-9 stroke-[1.5]" />
              </div>
              <h3 className="text-base font-extrabold text-[#0F172A]">Instant Score &amp; Export</h3>
              <p className="text-xs text-neutral-600 max-w-xs leading-relaxed">
                Candidates receive results immediately on screen and by email, while admins export ranked .xlsx sheets.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. "Get easily started in 3 simple steps" Horizontal Stepper */}
      <section className="py-16 px-6 bg-white">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A]">
            Get easily started in <span className="text-[#4F46E5]">3 simple steps</span>
          </h2>

          <div className="mt-12 relative grid grid-cols-1 sm:grid-cols-3 gap-8 items-start">
            <div
              aria-hidden="true"
              className="hidden sm:block absolute top-5 left-1/6 right-1/6 h-px bg-slate-200"
            />
            {[
              { num: '1', label: 'Sign In via Email' },
              { num: '2', label: 'System & Camera Check' },
              { num: '3', label: 'Take Exam & View Score' },
            ].map((step) => (
              <div key={step.num} className="relative z-10 flex flex-col items-center space-y-3">
                <div className="w-10 h-10 rounded-full bg-[#0F172A] border border-[#0F172A] text-white text-xs font-extrabold flex items-center justify-center shadow-2xs">
                  {step.num}
                </div>
                <p className="text-xs sm:text-sm font-bold text-[#0F172A]">{step.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. How HRXam Works — Integrity Architecture */}
      <section id="how-it-works" className="py-20 px-6 bg-[#F8FAFC] border-y border-slate-200 scroll-mt-16">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#0F172A] tracking-tight">
              How <span className="text-[#4F46E5]">HRXam</span> Works
            </h2>
            <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto mt-3 leading-relaxed">
              HRXam is a next-generation remote proctoring platform by HRX Tech Solutions designed to ensure fair, cheat-resistant examinations using real-time browser security, computer vision, and instant score delivery.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white p-7 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div>
                <div className="w-12 h-12 bg-[#EEF2FF] text-[#4F46E5] border border-indigo-100 rounded-xl flex items-center justify-center mb-5">
                  <UserCheck className="w-6 h-6" />
                </div>
                <h3 className="font-extrabold text-[#0F172A] mb-2 text-lg">
                  1. System Readiness Verification
                </h3>
                <p className="text-slate-600 leading-relaxed text-xs sm:text-sm">
                  Before an exam begins, candidates undergo a structured technical check ensuring their camera, microphone, fullscreen mode, and network meet proctoring standards.
                </p>
              </div>
            </div>

            <div className="bg-white p-7 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div>
                <div className="w-12 h-12 bg-[#ECFDF5] text-[#059669] border border-emerald-200 rounded-xl flex items-center justify-center mb-5">
                  <Eye className="w-6 h-6" />
                </div>
                <h3 className="font-extrabold text-[#0F172A] mb-2 text-lg">
                  2. Continuous Environmental AI Monitoring
                </h3>
                <p className="text-slate-600 leading-relaxed text-xs sm:text-sm">
                  During the assessment, AI monitors the candidate&apos;s environment in real time. Flags are captured with visual snapshots for mobile devices, multiple faces, external voices, or focus losses.
                </p>
              </div>
            </div>

            <div className="bg-white p-7 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div>
                <div className="w-12 h-12 bg-slate-100 text-[#0F172A] border border-slate-200 rounded-xl flex items-center justify-center mb-5">
                  <MonitorPlay className="w-6 h-6" />
                </div>
                <h3 className="font-extrabold text-[#0F172A] mb-2 text-lg">
                  3. Real-Time Proctor Supervision &amp; Instant Ranked Results
                </h3>
                <p className="text-neutral-600 leading-relaxed text-xs sm:text-sm">
                  Administrators supervise candidates through a live telemetry dashboard, candidates see and receive their scores by email immediately on submit, and admins export ranked .xlsx sheets in one click.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. "How Can We Assist You?" Integrated Support & Help Center */}
      <section id="support" className="py-20 px-6 bg-white scroll-mt-16">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#0F172A] tracking-tight">
              How Can We <span className="text-[#4F46E5]">Assist You?</span>
            </h2>
            <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto mt-3 leading-relaxed">
              Find immediate answers for camera setup, fullscreen permissions, and exam troubleshooting, or reach our technical support desk directly below.
            </p>
          </div>

          {/* 3 Quick Diagnostic Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-14">
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs">
              <div className="w-10 h-10 bg-[#EEF2FF] text-[#4F46E5] border border-indigo-100 rounded-xl flex items-center justify-center mb-4">
                <Camera className="w-5 h-5" />
              </div>
              <h3 className="text-base font-extrabold text-[#0F172A] mb-1.5">Webcam &amp; Audio Check</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Ensure your camera and microphone are allowed in browser site permissions and no other video app is using them.
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs">
              <div className="w-10 h-10 bg-[#ECFDF5] text-[#059669] border border-emerald-200 rounded-xl flex items-center justify-center mb-4">
                <MonitorCheck className="w-5 h-5" />
              </div>
              <h3 className="text-base font-extrabold text-[#0F172A] mb-1.5">Fullscreen &amp; Display</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Keep your examination window in fullscreen mode and avoid switching tabs or using external monitors during the test.
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs">
              <div className="w-10 h-10 bg-slate-100 text-[#0F172A] border border-slate-200 rounded-xl flex items-center justify-center mb-4">
                <Wifi className="w-5 h-5" />
              </div>
              <h3 className="text-base font-extrabold text-[#0F172A] mb-1.5">Network &amp; Reconnect</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Your answers auto-save continuously. If your connection flickers, reconnect promptly without closing the exam tab.
              </p>
            </div>
          </div>

          {/* FAQ Accordion + Contact Support Desk Form */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-6 space-y-4">
              <h3 className="text-lg font-extrabold text-[#0F172A] flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-[#4F46E5]" />
                <span>Frequently Asked Questions</span>
              </h3>
              <div className="divide-y divide-sky-100 border border-cyan-100 rounded-2xl bg-[#ECFAFE]/40 px-5">
                {FAQS.map((item, idx) => {
                  const isOpen = openFaqIdx === idx;
                  return (
                    <div key={item.q} className="py-4">
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                        className="w-full flex items-center justify-between text-left gap-3 cursor-pointer"
                      >
                        <span className="text-xs sm:text-sm font-bold text-neutral-900">{item.q}</span>
                        <ChevronDown
                          className={`w-4 h-4 text-[#00AEDB] shrink-0 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <p className="mt-2 text-xs text-neutral-600 leading-relaxed">{item.a}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-6 bg-white rounded-2xl border border-cyan-100 shadow-sm p-6 sm:p-7 space-y-4">
              <h3 className="text-lg font-extrabold text-neutral-900">Contact Support Desk</h3>
              {supportSuccess ? (
                <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm space-y-2">
                  <div className="flex items-center gap-2 font-extrabold">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    <span>Support Ticket Received</span>
                  </div>
                  <p className="text-emerald-800">
                    Thank you! Our proctoring team has received your inquiry and will reply via email.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSupportSuccess(false)}
                    className="text-xs font-bold text-[#00AEDB] hover:underline cursor-pointer"
                  >
                    Send another message
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSupportSubmit} className="space-y-3.5">
                  {supportError && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{supportError}</span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={supportForm.name}
                        onChange={(e) =>
                          setSupportForm((p) => ({ ...p, name: e.target.value }))
                        }
                        placeholder="Your name"
                        className="w-full px-3.5 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-[#00AEDB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">
                        Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={supportForm.email}
                        onChange={(e) =>
                          setSupportForm((p) => ({ ...p, email: e.target.value }))
                        }
                        placeholder="you@gmail.com"
                        className="w-full px-3.5 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-[#00AEDB]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Category
                    </label>
                    <select
                      value={supportForm.category}
                      onChange={(e) =>
                        setSupportForm((p) => ({ ...p, category: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 text-xs border border-neutral-200 rounded-lg bg-white focus:outline-none focus:border-[#00AEDB]"
                    >
                      <option value="TECHNICAL">Camera / Mic / Technical Issue</option>
                      <option value="EXAM">Exam Access or Timer</option>
                      <option value="ACCOUNT">Login / Credentials</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Message
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={supportForm.message}
                      onChange={(e) =>
                        setSupportForm((p) => ({ ...p, message: e.target.value }))
                      }
                      placeholder="Describe your question or issue..."
                      className="w-full px-3.5 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-[#00AEDB]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={supportSending}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {supportSending ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Submit Support Request</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 6. "Trusted by our students" Testimonial Pager */}
      <section className="py-16 px-6 bg-white">
        <div className="max-w-2xl mx-auto text-center space-y-6">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A]">
            Trusted by our <span className="text-[#4F46E5]">students</span>
          </h2>

          <div
            onMouseEnter={() => setStoryPaused(true)}
            onMouseLeave={() => setStoryPaused(false)}
            className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-7 text-left space-y-5 transition-all duration-500"
          >
            <div key={storyIdx} className="flex items-start gap-3 animate-in fade-in duration-500">
              <Quote className="w-6 h-6 text-[#4F46E5] shrink-0 mt-0.5" />
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {currentStory.quote}
              </p>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#0F172A] text-white text-xs font-bold flex items-center justify-center">
                  {currentStory.name
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)}
                </div>
                <div>
                  <p className="text-xs font-extrabold text-[#0F172A]">{currentStory.name}</p>
                  <p className="text-[11px] text-slate-500">{currentStory.role}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <button
                  type="button"
                  onClick={() =>
                    setStoryIdx((i) => (i - 1 + TESTIMONIALS.length) % TESTIMONIALS.length)
                  }
                  aria-label="Previous testimonial"
                  className="p-1.5 rounded-lg hover:bg-white text-slate-500 hover:text-[#4F46E5] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <span className="tabular-nums">
                  {String(storyIdx + 1).padStart(2, '0')} /{' '}
                  {String(TESTIMONIALS.length).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => setStoryIdx((i) => (i + 1) % TESTIMONIALS.length)}
                  aria-label="Next testimonial"
                  className="p-1.5 rounded-lg hover:bg-white text-slate-500 hover:text-[#4F46E5] cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Deep Slate Navy Editorial Footer */}
      <footer className="mt-auto bg-[#0F172A] text-slate-300 border-t border-slate-800 py-14 px-6">
        <div className="max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8 text-xs">
          <div className="space-y-3">
            <div className="inline-block bg-white px-2.5 py-1 rounded-lg shadow-xs">
              <BrandLogo size="md" variant="dark" />
            </div>
            <p className="text-slate-400 leading-relaxed">
              Online proctored examination platform by HRX Tech Solutions for secure hiring, assessments, and ranked reporting.
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-extrabold text-white">HRXam</p>
            <ul className="space-y-1.5 text-slate-400">
              <li>
                <Link href="#how-it-works" className="hover:text-indigo-400 transition-colors">
                  How it works
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-indigo-400 transition-colors">
                  Portal Login
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="font-extrabold text-white">Support</p>
            <ul className="space-y-1.5 text-slate-400">
              <li>
                <Link href="#support" className="hover:text-indigo-400 transition-colors">
                  Help Center
                </Link>
              </li>
              <li>
                <Link href="#support" className="hover:text-indigo-400 transition-colors">
                  Camera &amp; Mic Guide
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="font-extrabold text-white">Organization</p>
            <p className="text-slate-400">HRX Tech Solutions</p>
            <p className="text-slate-500">
              &copy; {new Date().getFullYear()} HRX Tech Solutions.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
