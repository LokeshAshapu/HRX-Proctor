import nodemailer, { Transporter } from 'nodemailer';
import fs from 'fs';
import path from 'path';
import { Role } from '../models/User';
import prisma from '../lib/prisma';

export interface EmailPayload {
  to: string | string[];
  subject: string;
  heading: string;
  bodyLines: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  accentColor?: string;
}

class EmailService {
  private transporter: Transporter | null = null;
  private isSmtpConfigured = false;
  private logFilePath: string;

  constructor() {
    this.logFilePath = path.join(__dirname, '../../temp_storage/email_notifications.log');
    this.initTransporter();
  }

  private initTransporter() {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT || 587);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS || process.env.EMAIL_API_KEY;

    if (host && user && pass && pass !== 'your_email_api_key') {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: process.env.SMTP_SECURE === 'true' || port === 465,
        auth: { user, pass },
      });
      this.isSmtpConfigured = true;
      console.log(`[EmailService] SMTP transport configured (${host}:${port})`);
    } else {
      // Local JSON transport fallback so all notifications are captured & logged without failing
      this.transporter = nodemailer.createTransport({ jsonTransport: true });
      this.isSmtpConfigured = false;
      console.log('[EmailService] Running in local log mode (set SMTP_HOST, SMTP_USER, SMTP_PASS in backend/.env for live SMTP delivery)');
    }
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private buildEmailHtml(payload: EmailPayload): string {
    const accent = payload.accentColor || '#2563eb';
    const paragraphs = payload.bodyLines
      .map((line) => `<p style="margin:0 0 12px;color:#334155;font-size:15px;line-height:1.6;">${this.escapeHtml(line)}</p>`)
      .join('');
    const ctaBlock =
      payload.ctaLabel && payload.ctaUrl
        ? `<div style="margin:24px 0 8px;"><a href="${this.escapeHtml(payload.ctaUrl)}" style="display:inline-block;padding:12px 22px;background:${accent};color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">${this.escapeHtml(payload.ctaLabel)}</a></div>`
        : '';

    return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:${accent};padding:20px 28px;">
      <h1 style="margin:0;color:#ffffff;font-size:18px;font-weight:700;">ProctorGuard AI</h1>
    </div>
    <div style="padding:28px;">
      <h2 style="margin:0 0 16px;color:#0f172a;font-size:20px;">${this.escapeHtml(payload.heading)}</h2>
      ${paragraphs}
      ${ctaBlock}
    </div>
    <div style="padding:16px 28px;background:#f1f5f9;color:#64748b;font-size:12px;">
      Automated notification from ProctorGuard AI Examination &amp; Proctoring Portal.
    </div>
  </div>
</body>
</html>`;
  }

  async send(payload: EmailPayload): Promise<void> {
    try {
      if (!this.transporter) this.initTransporter();
      const recipients = Array.isArray(payload.to)
        ? payload.to.map((e) => e.trim()).filter(Boolean)
        : [payload.to.trim()].filter(Boolean);

      if (recipients.length === 0) return;

      const from = process.env.EMAIL_FROM || 'ProctorGuard AI <noreply@proctorguard.local>';
      const text = [payload.heading, '', ...payload.bodyLines, payload.ctaUrl ? `\nLink: ${payload.ctaUrl}` : '']
        .filter(Boolean)
        .join('\n');

      await this.transporter!.sendMail({
        from,
        to: recipients.join(', '),
        subject: payload.subject,
        text,
        html: this.buildEmailHtml(payload),
      });

      this.appendLog({
        timestamp: new Date().toISOString(),
        mode: this.isSmtpConfigured ? 'smtp' : 'local-log',
        to: recipients,
        subject: payload.subject,
        heading: payload.heading,
      });
    } catch (err: any) {
      console.error('[EmailService] Failed to send email:', err?.message || err);
    }
  }

  private appendLog(entry: Record<string, unknown>) {
    try {
      const dir = path.dirname(this.logFilePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(this.logFilePath, JSON.stringify(entry) + '\n', 'utf8');
    } catch {
      // Ignore filesystem log errors in read-only environments
    }
  }

  /** Fire-and-forget wrapper so email delivery never blocks API responses */
  dispatch(promise: Promise<void>) {
    promise.catch((err) => console.error('[EmailService] Dispatch error:', err?.message || err));
  }

  private getFrontendUrl(): string {
    return process.env.FRONTEND_URL || 'http://localhost:3000';
  }

  async notifyAdmins(subject: string, heading: string, bodyLines: string[], accentColor?: string): Promise<void> {
    try {
      const admins = await prisma.user.findMany({ where: { role: Role.ADMIN }, select: { email: true } });
      const emails = new Set<string>(admins.map((a: any) => a.email).filter(Boolean));
      if (process.env.ADMIN_NOTIFICATION_EMAIL) {
        emails.add(process.env.ADMIN_NOTIFICATION_EMAIL.trim());
      }
      if (emails.size === 0) return;
      await this.send({
        to: Array.from(emails),
        subject,
        heading,
        bodyLines,
        ctaLabel: 'Open Admin Portal',
        ctaUrl: `${this.getFrontendUrl()}/admin`,
        accentColor,
      });
    } catch (err: any) {
      console.error('[EmailService] notifyAdmins error:', err?.message || err);
    }
  }

  async sendRegistrationEmail(user: { name: string; email: string; status?: string }): Promise<void> {
    await this.send({
      to: user.email,
      subject: 'Welcome to ProctorGuard AI — Registration Received',
      heading: `Welcome, ${user.name}!`,
      bodyLines: [
        'Your candidate account has been created on ProctorGuard AI.',
        `Current account status: ${user.status || 'PENDING_VERIFICATION'}.`,
        'You will receive another email once your account is verified/approved by an administrator.',
      ],
      ctaLabel: 'Go to Portal',
      ctaUrl: `${this.getFrontendUrl()}/login`,
    });
    await this.notifyAdmins(
      `[Admin] New Candidate Registered: ${user.name}`,
      'New Candidate Registration',
      [`Name: ${user.name}`, `Email: ${user.email}`, `Status: ${user.status || 'PENDING_VERIFICATION'}`]
    );
  }

  async sendEmailVerifiedEmail(user: { name: string; email: string }): Promise<void> {
    await this.send({
      to: user.email,
      subject: 'Email Verified — ProctorGuard AI',
      heading: 'Email Address Verified',
      bodyLines: [
        `Hi ${user.name}, your email address has been verified successfully.`,
        'An administrator will review and approve your account shortly.',
      ],
      accentColor: '#16a34a',
    });
  }

  async sendCandidateStatusChangedEmail(user: { name: string; email: string }, status: string): Promise<void> {
    const isApproved = status === 'APPROVED';
    await this.send({
      to: user.email,
      subject: `Account Status Updated: ${status} — ProctorGuard AI`,
      heading: `Your Account Is ${status}`,
      bodyLines: [
        `Hi ${user.name},`,
        `An administrator has updated your account status to: ${status}.`,
        isApproved
          ? 'You can now log in and view your assigned examinations.'
          : 'If you have questions about this change, please contact support.',
      ],
      ctaLabel: isApproved ? 'Log In Now' : 'Contact Support',
      ctaUrl: `${this.getFrontendUrl()}/${isApproved ? 'login' : 'support'}`,
      accentColor: isApproved ? '#16a34a' : '#dc2626',
    });
  }

  async sendCandidateDeletedEmail(user: { name: string; email: string }): Promise<void> {
    await this.send({
      to: user.email,
      subject: 'Account Removed — ProctorGuard AI',
      heading: 'Candidate Account Removed',
      bodyLines: [
        `Hi ${user.name},`,
        'Your candidate account and associated records have been removed from the ProctorGuard AI portal by an administrator.',
      ],
      accentColor: '#dc2626',
    });
  }

  async sendExamAssignedEmail(
    candidate: { name: string; email: string },
    exam: { title: string; durationMinutes?: number; startWindow?: Date; endWindow?: Date }
  ): Promise<void> {
    const lines = [
      `Hi ${candidate.name},`,
      `You have been assigned to the examination: "${exam.title}".`,
    ];
    if (exam.durationMinutes) lines.push(`Duration: ${exam.durationMinutes} minutes.`);
    if (exam.startWindow) lines.push(`Starts: ${new Date(exam.startWindow).toLocaleString()}`);
    if (exam.endWindow) lines.push(`Ends: ${new Date(exam.endWindow).toLocaleString()}`);
    lines.push('Please ensure your camera, microphone, and stable internet connection are ready before starting.');

    await this.send({
      to: candidate.email,
      subject: `Exam Assigned: ${exam.title}`,
      heading: `New Exam Assignment: ${exam.title}`,
      bodyLines: lines,
      ctaLabel: 'View My Exams',
      ctaUrl: `${this.getFrontendUrl()}/candidate`,
    });
  }

  async sendExamUnassignedEmail(candidate: { name: string; email: string }, examTitle: string): Promise<void> {
    await this.send({
      to: candidate.email,
      subject: `Exam Unassigned: ${examTitle}`,
      heading: 'Exam Assignment Removed',
      bodyLines: [
        `Hi ${candidate.name},`,
        `Your assignment for "${examTitle}" has been removed by an administrator.`,
      ],
      accentColor: '#d97706',
    });
  }

  async sendExamPublishedEmail(candidate: { name: string; email: string }, exam: { title: string; durationMinutes?: number }): Promise<void> {
    await this.send({
      to: candidate.email,
      subject: `Exam Published & Ready: ${exam.title}`,
      heading: `Exam Now Available: ${exam.title}`,
      bodyLines: [
        `Hi ${candidate.name},`,
        `The exam "${exam.title}" has been published and is now available on your dashboard.`,
        exam.durationMinutes ? `Duration: ${exam.durationMinutes} minutes.` : '',
      ].filter(Boolean),
      ctaLabel: 'Open Dashboard',
      ctaUrl: `${this.getFrontendUrl()}/candidate`,
      accentColor: '#16a34a',
    });
  }

  async sendExamRewriteAllowedEmail(candidate: { name: string; email: string }, examTitle: string): Promise<void> {
    await this.send({
      to: candidate.email,
      subject: `Exam Rewrite Granted: ${examTitle}`,
      heading: 'Exam Rewrite Permitted',
      bodyLines: [
        `Hi ${candidate.name},`,
        `An administrator has granted you permission to rewrite "${examTitle}".`,
        'You can log in to your candidate dashboard to start a fresh attempt.',
      ],
      ctaLabel: 'Start Rewrite',
      ctaUrl: `${this.getFrontendUrl()}/candidate`,
    });
  }

  async sendExamDeletedEmail(candidate: { name: string; email: string }, examTitle: string): Promise<void> {
    await this.send({
      to: candidate.email,
      subject: `Exam Removed: ${examTitle}`,
      heading: 'Examination Removed',
      bodyLines: [
        `Hi ${candidate.name},`,
        `The examination "${examTitle}" has been removed from the portal by an administrator.`,
      ],
      accentColor: '#64748b',
    });
  }

  async sendAttemptStartedEmail(candidate: { name: string; email: string }, examTitle: string): Promise<void> {
    await this.send({
      to: candidate.email,
      subject: `Exam Started: ${examTitle}`,
      heading: 'Examination Session Started',
      bodyLines: [
        `Hi ${candidate.name},`,
        `Your attempt for "${examTitle}" has started. Proctoring and recording are active.`,
      ],
    });
  }

  async sendCandidateCredentialsEmail(payload: {
    name: string;
    email: string;
    password: string;
    examTitle?: string;
  }): Promise<void> {
    const lines = [
      `Hi ${payload.name},`,
      'Your HRX Proctor candidate account has been provisioned by an administrator.',
      `Login Email: ${payload.email}`,
      `Temporary Password: ${payload.password}`,
      payload.examTitle ? `Assigned Examination: ${payload.examTitle}` : '',
      'Please sign in using these credentials and keep your password secure.',
    ].filter(Boolean);

    await this.send({
      to: payload.email,
      subject: 'Your HRX Proctor Login Credentials',
      heading: 'Portal Access & Login Credentials',
      bodyLines: lines,
      ctaLabel: 'Sign In to Portal',
      ctaUrl: `${this.getFrontendUrl()}/login`,
      accentColor: '#0891b2',
    });
  }

  async sendAttemptSubmittedEmail(
    candidate: { name: string; email: string },
    examTitle: string,
    summary: { obtainedMarks: number; totalMarks: number; percentage: number; pass: boolean; status: string }
  ): Promise<void> {
    await this.send({
      to: candidate.email,
      subject: `Exam Submitted: ${examTitle}`,
      heading: 'Examination Submitted Successfully',
      bodyLines: [
        `Hi ${candidate.name},`,
        `Your submission for "${examTitle}" has been recorded successfully.`,
        'Your responses and proctoring logs are currently under administrator evaluation.',
        'You will receive an email notification as soon as your official result is approved and published.',
      ],
      ctaLabel: 'Open Candidate Dashboard',
      ctaUrl: `${this.getFrontendUrl()}/candidate/dashboard`,
      accentColor: '#0891b2',
    });
    await this.notifyAdmins(
      `[Admin] Exam Submitted: ${candidate.name} — ${examTitle}`,
      'Candidate Exam Submitted',
      [
        `Candidate: ${candidate.name} (${candidate.email})`,
        `Exam: ${examTitle}`,
        `Score: ${summary.obtainedMarks}/${summary.totalMarks} (${summary.percentage.toFixed(1)}%)`,
        `Status: ${summary.status}`,
      ]
    );
  }

  async sendViolationAlertEmail(
    candidate: { name: string; email: string },
    examTitle: string,
    violation: { type: string; severity: string; description?: string }
  ): Promise<void> {
    await this.notifyAdmins(
      `[Proctor Alert - ${violation.severity}] ${violation.type}: ${candidate.name}`,
      'Proctoring Violation Detected',
      [
        `Candidate: ${candidate.name} (${candidate.email})`,
        `Exam: ${examTitle}`,
        `Violation: ${violation.type} (${violation.severity})`,
        violation.description ? `Details: ${violation.description}` : '',
      ].filter(Boolean),
      '#dc2626'
    );

    if (violation.severity === 'HIGH' || violation.severity === 'CRITICAL') {
      await this.send({
        to: candidate.email,
        subject: `Proctoring Warning (${violation.severity}): ${examTitle}`,
        heading: 'Proctoring Violation Warning',
        bodyLines: [
          `Hi ${candidate.name},`,
          `A ${violation.severity} proctoring violation (${violation.type}) was flagged during "${examTitle}".`,
          violation.description || 'Please follow exam rules to avoid session termination.',
        ],
        accentColor: '#dc2626',
      });
    }
  }

  async sendAttemptActionEmail(
    candidate: { name: string; email: string },
    examTitle: string,
    action: 'LOCKED' | 'UNLOCKED' | 'FORCE_SUBMITTED',
    reason?: string
  ): Promise<void> {
    const labelMap = {
      LOCKED: 'Session Locked by Proctor',
      UNLOCKED: 'Session Unlocked by Proctor',
      FORCE_SUBMITTED: 'Session Force-Submitted by Administrator',
    };
    await this.send({
      to: candidate.email,
      subject: `${labelMap[action]}: ${examTitle}`,
      heading: labelMap[action],
      bodyLines: [
        `Hi ${candidate.name},`,
        `Your attempt for "${examTitle}" was ${action.toLowerCase().replace('_', ' ')} by an administrator.`,
        reason ? `Note: ${reason}` : '',
      ].filter(Boolean),
      accentColor: action === 'UNLOCKED' ? '#16a34a' : '#dc2626',
    });
  }

  async sendResultVerifiedEmail(
    candidate: { name: string; email: string },
    examTitle: string,
    result: { obtainedMarks: number; totalMarks: number; percentage: number; pass: boolean; status: string }
  ): Promise<void> {
    await this.send({
      to: candidate.email,
      subject: `Official Result Published: ${examTitle}`,
      heading: `Result Verified: ${examTitle}`,
      bodyLines: [
        `Hi ${candidate.name},`,
        `Your official result for "${examTitle}" has been verified (${result.status}).`,
        `Final Score: ${result.obtainedMarks} / ${result.totalMarks} (${result.percentage.toFixed(1)}%) — ${result.pass ? 'PASS' : 'FAIL'}.`,
      ],
      ctaLabel: 'View Official Result',
      ctaUrl: `${this.getFrontendUrl()}/candidate`,
      accentColor: result.pass ? '#16a34a' : '#dc2626',
    });
  }

  async sendSupportTicketCreatedEmail(ticket: {
    id: string;
    name: string;
    email: string;
    category: string;
    message: string;
  }): Promise<void> {
    await this.send({
      to: ticket.email,
      subject: `Support Ticket Received (#${ticket.id}) — ProctorGuard AI`,
      heading: 'We Received Your Support Request',
      bodyLines: [
        `Hi ${ticket.name},`,
        `Your ${ticket.category} support ticket (#${ticket.id}) has been logged.`,
        `Message: "${ticket.message}"`,
        'An administrator will review and respond shortly.',
      ],
    });
    await this.notifyAdmins(
      `[Support Ticket #${ticket.id}] ${ticket.category} from ${ticket.name}`,
      'New Support Ticket Submitted',
      [
        `From: ${ticket.name} (${ticket.email})`,
        `Category: ${ticket.category}`,
        `Message: ${ticket.message}`,
      ],
      '#d97706'
    );
  }

  async sendSupportTicketUpdatedEmail(ticket: {
    id: string;
    name: string;
    email: string;
    status: string;
    adminNotes?: string;
  }): Promise<void> {
    await this.send({
      to: ticket.email,
      subject: `Support Ticket #${ticket.id} Updated: ${ticket.status}`,
      heading: 'Support Ticket Status Updated',
      bodyLines: [
        `Hi ${ticket.name},`,
        `Your support ticket (#${ticket.id}) status is now: ${ticket.status}.`,
        ticket.adminNotes ? `Administrator Note: ${ticket.adminNotes}` : '',
      ].filter(Boolean),
      accentColor: ticket.status === 'RESOLVED' ? '#16a34a' : '#2563eb',
    });
  }

  async sendDelayedAnswerKeyEmail(
    candidate: { name: string; email: string },
    examTitle: string,
    summary: { obtainedMarks: number; totalMarks: number; percentage: number; pass: boolean },
    items: Array<{ questionNumber: number; questionText: string; selectedText: string; correctText: string; isCorrect: boolean }>
  ): Promise<void> {
    const lines = [
      `Hi ${candidate.name},`,
      `24 hours have passed since your "${examTitle}" submission. Here is your complete result & answer key copy:`,
      `Final Score: ${summary.obtainedMarks} / ${summary.totalMarks} (${summary.percentage.toFixed(1)}%) — ${summary.pass ? 'PASS' : 'FAIL'}.`,
      ...items.map(
        (it) =>
          `Q${it.questionNumber}: ${it.questionText} | Your Answer: ${it.selectedText} | Correct Answer: ${it.correctText} (${it.isCorrect ? 'Correct' : 'Incorrect'})`
      ),
    ];
    await this.send({
      to: candidate.email,
      subject: `Detailed Answer Key & Result Copy: ${examTitle}`,
      heading: `Detailed Answer Key — ${examTitle}`,
      bodyLines: lines,
      accentColor: '#0EA5E9',
    });
  }

  startDelayedAnswerKeyScheduler(): void {
    const trackerFile = path.join(__dirname, '../../temp_storage/answer_key_emailed.json');
    const formatOpt = (val: any, options: any[]) => {
      if (val === undefined || val === null || val === '') return 'Not answered';
      const optList = Array.isArray(options) ? options : [];
      const resolveSingle = (v: any) => {
        const key = String(v);
        const m = optList.find((o: any) => String(o?.id) === key);
        return m ? `${m.id}. ${m.text}` : key;
      };
      return Array.isArray(val) ? val.map(resolveSingle).join(', ') : resolveSingle(val);
    };

    const processDue = async () => {
      try {
        let sentIds: string[] = [];
        if (fs.existsSync(trackerFile)) {
          try {
            sentIds = JSON.parse(fs.readFileSync(trackerFile, 'utf8'));
          } catch {
            sentIds = [];
          }
        }
        const sentSet = new Set(sentIds);
        const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const cutoff7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

        const dueResults = await prisma.result.findMany({
          where: { createdAt: { lte: cutoff24h, gte: cutoff7d } },
          take: 25,
        });

        for (const r of dueResults) {
          if (sentSet.has(r.id)) continue;
          const [cand, ex, questions, answers] = await Promise.all([
            prisma.user.findUnique({ where: { id: r.candidateId }, select: { name: true, email: true } }),
            prisma.exam.findUnique({ where: { id: r.examId }, select: { title: true } }),
            prisma.question.findMany({ where: { examId: r.examId }, orderBy: { createdAt: 'asc' } }),
            prisma.answer.findMany({ where: { attemptId: r.attemptId } }),
          ]);
          if (cand?.email) {
            const items = questions.map((q: any, idx: number) => {
              const ans = answers.find((a: any) => String(a.questionId) === String(q.id));
              return {
                questionNumber: idx + 1,
                questionText: q.text || `Question ${idx + 1}`,
                selectedText: ans ? formatOpt(ans.selectedAnswer, q.options as any[]) : 'Not answered',
                correctText: formatOpt(q.correctAnswer, q.options as any[]),
                isCorrect: Boolean(ans?.isCorrect),
              };
            });
            await this.sendDelayedAnswerKeyEmail(
              { name: cand.name, email: cand.email },
              ex?.title || 'Assessment',
              {
                obtainedMarks: r.obtainedMarks,
                totalMarks: r.totalMarks,
                percentage: r.percentage || 0,
                pass: Boolean(r.pass),
              },
              items
            );
          }
          sentSet.add(r.id);
        }

        const dir = path.dirname(trackerFile);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(trackerFile, JSON.stringify(Array.from(sentSet).slice(-500)), 'utf8');
      } catch (err) {
        console.warn('[DelayedAnswerKeyScheduler] Check skipped:', (err as any)?.message || err);
      }
    };

    // Run every 15 minutes without blocking startup
    setInterval(processDue, 15 * 60 * 1000);
  }
}

export const emailService = new EmailService();
