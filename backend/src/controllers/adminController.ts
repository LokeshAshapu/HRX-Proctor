import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { Role, CandidateStatus } from '../models/User';
import { AttemptStatus } from '../models/Attempt';
import { AssignmentStatus } from '../models/Assignment';
import { googleDriveService } from '../services/googleDriveService';
import { emailService } from '../services/emailService';
import prisma, { withMongoId } from '../lib/prisma';

async function notifyAttemptCandidate(
  attempt: any,
  action: 'LOCKED' | 'UNLOCKED' | 'FORCE_SUBMITTED',
  reason?: string
) {
  const [candidate, exam] = await Promise.all([
    prisma.user.findUnique({ where: { id: attempt.candidateId }, select: { name: true, email: true } }),
    prisma.exam.findUnique({ where: { id: attempt.examId }, select: { title: true } }),
  ]);
  if (candidate?.email) {
    await emailService.sendAttemptActionEmail(
      { name: candidate.name, email: candidate.email },
      exam?.title || 'Exam',
      action,
      reason
    );
  }
}

export const getCandidates = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status, countOnly } = req.query;
    const where: any = { role: Role.CANDIDATE };
    if (status && status !== 'ALL') {
      if (status === 'PENDING') {
        where.status = { in: [CandidateStatus.PENDING_VERIFICATION, 'PENDING'] };
      } else {
        where.status = String(status);
      }
    }

    if (countOnly === 'true') {
      const count = await prisma.user.count({ where });
      return res.json({ success: true, count });
    }

    const candidates = await prisma.user.findMany({
      where,
      select: {
        id: true, name: true, email: true, role: true, status: true,
        emailVerifiedAt: true, createdAt: true, updatedAt: true
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json({ success: true, candidates: withMongoId(candidates) });
  } catch (err) {
    next(err);
  }
};

export const updateCandidateStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const { status } = req.body;
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ success: false, message: 'Candidate not found' });
    const user = await prisma.user.update({ where: { id }, data: { status } });
    emailService.dispatch(
      emailService.sendCandidateStatusChangedEmail({ name: user.name, email: user.email }, status)
    );
    res.json({ success: true, message: 'Status updated' });
  } catch (err) {
    next(err);
  }
};

export const approveCandidate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing || (existing.role && existing.role.toUpperCase() !== Role.CANDIDATE)) {
      return res.status(404).json({ success: false, message: 'Candidate not found' });
    }
    const user = await prisma.user.update({ where: { id }, data: { status: CandidateStatus.APPROVED } });
    emailService.dispatch(
      emailService.sendCandidateStatusChangedEmail({ name: user.name, email: user.email }, CandidateStatus.APPROVED)
    );
    res.status(200).json({ success: true, message: 'Candidate approved successfully' });
  } catch (err) {
    next(err);
  }
};

export const deleteCandidate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Candidate not found' });
    }

    if (user.role && user.role.toUpperCase() === Role.ADMIN) {
      return res.status(403).json({ success: false, message: 'Admin accounts cannot be deleted' });
    }

    await prisma.user.delete({ where: { id } });

    emailService.dispatch(
      emailService.sendCandidateDeletedEmail({ name: user.name, email: user.email })
    );

    res.status(200).json({ 
      success: true, 
      message: `Candidate "${user.name || user.email}" deleted successfully` 
    });
  } catch (err) {
    next(err);
  }
};

function generateStrongPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*_-+=?';
  const all = upper + lower + digits + symbols;
  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];
  while (chars.length < length) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export const bulkInviteCandidates = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { emails, examId } = req.body;
    const rawList: string[] = Array.isArray(emails)
      ? emails.map((e: any) => String(e))
      : typeof emails === 'string'
      ? emails.split(/[\s,;]+/)
      : [];

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const uniqueEmails = Array.from(
      new Set(rawList.map((e) => e.trim().toLowerCase()).filter((e) => emailRegex.test(e)))
    );

    if (uniqueEmails.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide at least one valid email address.',
      });
    }

    let exam: any = null;
    if (examId) {
      exam = await prisma.exam.findUnique({ where: { id: String(examId) } });
      if (!exam) {
        return res.status(404).json({ success: false, message: 'Selected exam not found.' });
      }
    }

    const created: Array<{ email: string; name: string }> = [];
    const skipped: Array<{ email: string; reason: string }> = [];

    for (const email of uniqueEmails) {
      const existing = await prisma.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
      });

      if (existing) {
        if (exam && existing.role === Role.CANDIDATE) {
          const existingAssign = await prisma.assignment.findFirst({
            where: { examId: exam.id, candidateId: existing.id },
          });
          if (!existingAssign) {
            await prisma.assignment.create({
              data: {
                examId: exam.id,
                candidateId: existing.id,
                scheduledAt: new Date(),
                allowedAttempts: 1,
                status: AssignmentStatus.PENDING,
              },
            });
            emailService.dispatch(
              emailService.sendExamAssignedEmail(
                { name: existing.name, email: existing.email },
                { title: exam.title, durationMinutes: exam.duration }
              )
            );
          }
        }
        skipped.push({ email, reason: 'Already registered' });
        continue;
      }

      const localPart = email.split('@')[0].replace(/[._-]+/g, ' ').trim();
      const displayName =
        localPart
          .split(/\s+/)
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ') || 'Candidate';

      const strongPassword = generateStrongPassword(16);
      const passwordHash = await bcrypt.hash(strongPassword, 12);

      const user = await prisma.user.create({
        data: {
          name: displayName,
          email,
          passwordHash,
          role: Role.CANDIDATE,
          status: CandidateStatus.APPROVED,
          emailVerifiedAt: new Date(),
        },
      });

      if (exam) {
        await prisma.assignment.create({
          data: {
            examId: exam.id,
            candidateId: user.id,
            scheduledAt: new Date(),
            allowedAttempts: 1,
            status: AssignmentStatus.PENDING,
          },
        });
      }

      emailService.dispatch(
        emailService.sendCandidateCredentialsEmail({
          name: user.name,
          email: user.email,
          password: strongPassword,
          examTitle: exam?.title,
        })
      );

      created.push({ email: user.email, name: user.name });
    }

    res.status(201).json({
      success: true,
      message: `Provisioned ${created.length} candidate(s) and dispatched login credentials via email.`,
      createdCount: created.length,
      skippedCount: skipped.length,
      created,
      skipped,
    });
  } catch (err) {
    next(err);
  }
};

export const getLiveCandidates = async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

    const [attempts, assignments] = await Promise.all([
      prisma.attempt.findMany({
        select: {
          id: true, candidateId: true, examId: true, status: true, startedAt: true,
          submittedAt: true, expiresAt: true, score: true, percentage: true,
          resultStatus: true, updatedAt: true, createdAt: true
        },
        orderBy: { createdAt: 'desc' },
        take: 60
      }),
      prisma.assignment.findMany({
        where: { status: { in: [AssignmentStatus.PENDING, AssignmentStatus.ACTIVE] } },
        select: { id: true, candidateId: true, examId: true, status: true, scheduledAt: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 30
      }).catch(() => [])
    ]);

    const candidateIdSet = new Set<string>();
    const examIdSet = new Set<string>();
    const attemptIdList: string[] = [];

    attempts.forEach((a) => {
      attemptIdList.push(a.id);
      if (a.candidateId) candidateIdSet.add(a.candidateId);
      if (a.examId) examIdSet.add(a.examId);
    });

    assignments.forEach((a) => {
      if (a.candidateId) candidateIdSet.add(a.candidateId);
      if (a.examId) examIdSet.add(a.examId);
    });

    const cIdsToFetch = Array.from(candidateIdSet);
    const eIdsToFetch = Array.from(examIdSet);

    const [users, exams, results, violations] = await Promise.all([
      cIdsToFetch.length > 0 ? prisma.user.findMany({ where: { id: { in: cIdsToFetch } }, select: { id: true, name: true, email: true } }) : Promise.resolve([]),
      eIdsToFetch.length > 0 ? prisma.exam.findMany({ where: { id: { in: eIdsToFetch } }, select: { id: true, title: true, duration: true, scoringRules: true } }) : Promise.resolve([]),
      attemptIdList.length > 0
        ? prisma.result.findMany({
            where: { attemptId: { in: attemptIdList } },
            select: {
              attemptId: true, obtainedMarks: true, totalMarks: true, percentage: true,
              pass: true, status: true, totalQuestions: true, attempted: true,
              correct: true, wrong: true, unanswered: true, timeTaken: true,
              riskScore: true, createdAt: true
            }
          })
        : Promise.resolve([]),
      (attemptIdList.length > 0 || cIdsToFetch.length > 0)
        ? prisma.violationEvent.findMany({
            where: {
              OR: [
                ...(attemptIdList.length > 0 ? [{ attemptId: { in: attemptIdList } }] : []),
                ...(cIdsToFetch.length > 0 ? [{ candidateId: { in: cIdsToFetch } }] : [])
              ]
            },
            select: {
              id: true, attemptId: true, candidateId: true, type: true, severity: true,
              detectedAt: true, description: true, actionTaken: true,
              hasScreenshot: true, driveUrl: true, driveFolderUrl: true
            },
            orderBy: { detectedAt: 'desc' },
            take: 250
          })
        : Promise.resolve([])
    ]);

    const userMap = new Map<string, any>(users.map((u) => [u.id, withMongoId(u)]));
    const examMap = new Map<string, any>(exams.map((e) => [e.id, withMongoId(e)]));
    const resultMap = new Map<string, any>(results.map((r) => [r.attemptId, r]));

    const violationMapByAttempt = new Map<string, any[]>();
    const violationMapByCandidate = new Map<string, any[]>();

    for (const v of violations) {
      const candIdStr = v.candidateId ? v.candidateId.toString() : '';

      const vObj = {
        id: v.id,
        _id: v.id,
        type: v.type,
        severity: v.severity,
        detectedAt: v.detectedAt,
        description: v.description || '',
        screenshot: '',
        hasScreenshot: Boolean(v.hasScreenshot),
        driveUrl: v.driveUrl || '',
        actionTaken: v.actionTaken
      };

      if (v.attemptId) {
        const attStr = v.attemptId.toString();
        if (!violationMapByAttempt.has(attStr)) violationMapByAttempt.set(attStr, []);
        const aList = violationMapByAttempt.get(attStr)!;
        if (aList.length < 25) aList.push(vObj);
      }

      if (candIdStr) {
        if (!violationMapByCandidate.has(candIdStr)) violationMapByCandidate.set(candIdStr, []);
        const cList = violationMapByCandidate.get(candIdStr)!;
        if (cList.length < 25) cList.push(vObj);
      }
    }

    const now = new Date();

    const attemptsData = attempts.map((doc: any) => {
      const cId = doc.candidateId || '';
      const eId = doc.examId || '';
      const candidate = userMap.get(cId) || { _id: cId, id: cId, name: cId ? `Candidate (${cId.slice(-4)})` : 'Candidate', email: '' };
      const exam = examMap.get(eId) || { _id: eId, id: eId, title: 'Assessment', duration: 60, totalMarks: 100 };
      const attIdStr = doc.id;
      const result = resultMap.get(attIdStr);

      let attemptViolations = violationMapByAttempt.get(attIdStr);
      if (!attemptViolations || attemptViolations.length === 0) {
        attemptViolations = violationMapByCandidate.get(cId) || [];
      }

      const riskScore = attemptViolations.reduce(
        (acc: number, v: any) => acc + (v.severity === 'CRITICAL' ? 40 : v.severity === 'HIGH' ? 20 : 5),
        0
      );

      let effectiveStatus = doc.status;
      if (['SUBMITTED', 'AUTO_SUBMITTED', 'FORCE_SUBMITTED', 'COMPLETED', 'TERMINATED'].includes(doc.status)) {
        effectiveStatus = doc.status;
      } else if (result || doc.submittedAt) {
        effectiveStatus = 'SUBMITTED';
        prisma.attempt.update({ where: { id: doc.id }, data: { status: AttemptStatus.SUBMITTED } }).catch(() => {});
      } else if (doc.status === 'IN_PROGRESS' && doc.expiresAt && now > new Date(doc.expiresAt)) {
        effectiveStatus = 'AUTO_SUBMITTED';
        prisma.attempt.update({ where: { id: doc.id }, data: { status: AttemptStatus.AUTO_SUBMITTED } }).catch(() => {});
      }

      const verificationStatus = result ? result.status : (doc.resultStatus || 'PENDING');

      return {
        attemptId: doc.id,
        candidateId: candidate.id,
        name: candidate.name || 'Candidate',
        email: candidate.email || '',
        examId: exam.id,
        examName: exam.title || 'Assessment',
        status: effectiveStatus,
        verificationStatus,
        startedAt: doc.startedAt,
        submittedAt: doc.submittedAt || (result ? result.createdAt : undefined),
        expiresAt: doc.expiresAt,
        score: result ? result.obtainedMarks : doc.score ?? 0,
        totalMarks: result ? result.totalMarks : (exam.totalMarks || 100),
        percentage: result ? result.percentage : doc.percentage ?? 0,
        resultStatus: result ? (result.pass ? 'PASS' : 'FAIL') : doc.resultStatus ?? 'PENDING',
        totalQuestions: result ? result.totalQuestions : 0,
        attempted: result ? result.attempted : 0,
        correct: result ? result.correct : 0,
        wrong: result ? result.wrong : 0,
        unanswered: result ? result.unanswered : 0,
        timeTaken: result ? result.timeTaken : 0,
        riskScore: Math.min(100, result?.riskScore ?? riskScore),
        violations: attemptViolations,
        camera: 'STARTED',
        screen: 'STARTED'
      };
    });

    const existingPairs = new Set(
      attempts.map((a: any) => `${a.candidateId || ''}_${a.examId || ''}`)
    );

    const assignedCandidatesData: any[] = [];
    for (const a of assignments) {
      const cId = a.candidateId || '';
      const eId = a.examId || '';
      const pairKey = `${cId}_${eId}`;

      if (cId && eId && !existingPairs.has(pairKey)) {
        existingPairs.add(pairKey);
        const cand = userMap.get(cId) || { id: cId, _id: cId, name: `Candidate (${cId.slice(-4)})`, email: '' };
        const ex = examMap.get(eId) || { id: eId, _id: eId, title: 'Assessment', duration: 60, totalMarks: 100 };
        const candidateViolations = violationMapByCandidate.get(cId) || [];

        assignedCandidatesData.push({
          attemptId: 'assigned_' + a.id,
          candidateId: cand._id || cId,
          name: cand.name || 'Candidate',
          email: cand.email || '',
          examId: ex._id || eId,
          examName: ex.title || 'Assessment',
          status: 'ASSIGNED',
          verificationStatus: 'PENDING',
          startedAt: undefined,
          submittedAt: undefined,
          expiresAt: undefined,
          score: 0,
          totalMarks: ex.totalMarks || 100,
          percentage: 0,
          resultStatus: 'PENDING',
          totalQuestions: 0,
          attempted: 0,
          correct: 0,
          wrong: 0,
          unanswered: 0,
          timeTaken: 0,
          riskScore: 0,
          violations: candidateViolations,
          camera: 'READY',
          screen: 'READY'
        });
      }
    }

    const allCandidates = [...attemptsData, ...assignedCandidatesData];
    res.status(200).json({ success: true, candidates: allCandidates });
  } catch (err) {
    next(err);
  }
};

export const lockAttempt = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const attemptId = String(req.params.attemptId);
    const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!attempt || !['IN_PROGRESS', 'PAUSED'].includes(attempt.status)) return res.status(400).json({ success: false, message: 'Attempt cannot be locked' });
    await prisma.attempt.update({ where: { id: attemptId }, data: { status: 'LOCKED' } });
    emailService.dispatch(notifyAttemptCandidate(attempt, 'LOCKED'));
    res.status(200).json({ success: true, message: 'Attempt locked' });
  } catch (err) {
    next(err);
  }
};

export const unlockAttempt = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const attemptId = String(req.params.attemptId);
    const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!attempt || attempt.status !== 'LOCKED') return res.status(400).json({ success: false, message: 'Attempt is not locked' });
    await prisma.attempt.update({ where: { id: attemptId }, data: { status: 'IN_PROGRESS' } });
    emailService.dispatch(notifyAttemptCandidate(attempt, 'UNLOCKED'));
    res.status(200).json({ success: true, message: 'Attempt unlocked' });
  } catch (err) {
    next(err);
  }
};

export const forceSubmitAttempt = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const attemptId = String(req.params.attemptId);
    const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!attempt) return res.status(404).json({ success: false, message: 'Attempt not found' });
    if (['TERMINATED', 'SUBMITTED', 'AUTO_SUBMITTED', 'FORCE_SUBMITTED'].includes(attempt.status)) return res.status(400).json({ success: false, message: 'Already finalized' });
    await prisma.attempt.update({ where: { id: attemptId }, data: { status: 'FORCE_SUBMITTED', submittedAt: new Date() } });

    await prisma.assignment.updateMany({
      where: { id: attempt.assignmentId },
      data: { status: 'COMPLETED' }
    });

    const { evaluateAttempt } = require('./attemptController');
    await evaluateAttempt(attemptId, attempt.candidateId);
    emailService.dispatch(notifyAttemptCandidate(attempt, 'FORCE_SUBMITTED'));
    res.status(200).json({ success: true, message: 'Attempt force submitted' });
  } catch (err) {
    next(err);
  }
};

export const getViolations = async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

    const limit = Math.min(100, Math.max(10, parseInt(req.query.limit as string) || 60));

    const rawViolations = await prisma.violationEvent.findMany({
      select: {
        id: true, candidateId: true, attemptId: true, type: true, severity: true,
        detectedAt: true, description: true, actionTaken: true,
        hasScreenshot: true, screenshot: true, driveUrl: true, driveFolderUrl: true
      },
      orderBy: { detectedAt: 'desc' },
      take: limit
    });

    const candidateIdSet = new Set<string>();
    const attemptIdSet = new Set<string>();

    rawViolations.forEach((v) => {
      if (v.candidateId) candidateIdSet.add(v.candidateId);
      if (v.attemptId) attemptIdSet.add(v.attemptId);
    });

    const candidateIds = Array.from(candidateIdSet);
    const attemptIds = Array.from(attemptIdSet);

    const [attempts, users] = await Promise.all([
      (candidateIds.length > 0 || attemptIds.length > 0)
        ? prisma.attempt.findMany({
            where: {
              OR: [
                ...(candidateIds.length > 0 ? [{ candidateId: { in: candidateIds } }] : []),
                ...(attemptIds.length > 0 ? [{ id: { in: attemptIds } }] : [])
              ]
            },
            select: { id: true, candidateId: true, examId: true, status: true, startedAt: true, submittedAt: true, score: true, percentage: true, createdAt: true },
            orderBy: { createdAt: 'desc' }
          })
        : Promise.resolve([]),
      candidateIds.length > 0
        ? prisma.user.findMany({ where: { id: { in: candidateIds } }, select: { id: true, name: true, email: true } })
        : Promise.resolve([])
    ]);

    const examIdSet = new Set<string>();
    attempts.forEach((att) => {
      if (att.examId) examIdSet.add(att.examId);
      if (att.candidateId) candidateIdSet.add(att.candidateId);
    });

    const missingUserIds = Array.from(candidateIdSet).filter(id => !users.some(u => u.id === id));
    const [extraUsers, exams] = await Promise.all([
      missingUserIds.length > 0
        ? prisma.user.findMany({ where: { id: { in: missingUserIds } }, select: { id: true, name: true, email: true } })
        : Promise.resolve([]),
      examIdSet.size > 0
        ? prisma.exam.findMany({ where: { id: { in: Array.from(examIdSet) } }, select: { id: true, title: true, duration: true } })
        : Promise.resolve([])
    ]);

    const allUsers = [...users, ...extraUsers];
    const userMap = new Map<string, any>(allUsers.map((u) => [u.id, withMongoId(u)]));
    const examMap = new Map<string, any>(exams.map((e) => [e.id, withMongoId({ ...e, totalMarks: 100 })]));

    const populatedAttempts = attempts.map((att) => {
      const cId = att.candidateId || '';
      const eId = att.examId || '';
      return withMongoId({
        ...att,
        candidateId: userMap.get(cId) || { _id: cId, id: cId, name: 'Candidate', email: '' },
        examId: examMap.get(eId) || { _id: eId, id: eId, title: 'Assessment', duration: 60, totalMarks: 100 }
      });
    });

    const attemptMap = new Map<string, any>(populatedAttempts.map((att: any) => [att.id, att]));

    const normalizedViolations = rawViolations.map((v) => {
      const attId = v.attemptId || null;
      const matchedAttempt = attId ? attemptMap.get(attId) : null;

      const directCandId = v.candidateId || '';
      const matchedCandId = matchedAttempt?.candidateId?.id || '';
      const effectiveCandId = directCandId || matchedCandId;

      const candidate = (effectiveCandId && userMap.get(effectiveCandId)) || 
        matchedAttempt?.candidateId || 
        (effectiveCandId ? { _id: effectiveCandId, id: effectiveCandId, name: `Candidate (${effectiveCandId.slice(-4)})`, email: '' } : { _id: 'unknown', id: 'unknown', name: 'Candidate', email: '' });

      const effectiveAttempt = matchedAttempt || {
        _id: attId || 'unknown_attempt',
        id: attId || 'unknown_attempt',
        examId: { _id: 'assessment', id: 'assessment', title: 'Assessment' }
      };

      return {
        _id: v.id,
        id: v.id,
        candidateId: candidate,
        attemptId: effectiveAttempt,
        type: v.type,
        severity: v.severity,
        detectedAt: v.detectedAt,
        description: v.description || '',
        actionTaken: v.actionTaken || 'LOG',
        hasScreenshot: Boolean(v.hasScreenshot || v.screenshot),
        screenshot: v.screenshot || '',
        snapshotImage: v.screenshot || '',
        driveUrl: v.driveUrl || v.driveFolderUrl
      };
    });

    res.status(200).json({
      success: true,
      violations: normalizedViolations,
      candidateAttempts: populatedAttempts
    });
  } catch (err) {
    next(err);
  }
};

export const getViolationProof = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const v = await prisma.violationEvent.findUnique({
      where: { id },
      select: { screenshot: true, snapshotImage: true, driveUrl: true, driveFolderUrl: true, attemptId: true, candidateId: true, detectedAt: true, type: true }
    });
    if (!v) return res.status(404).json({ success: false, message: 'Violation record not found' });
    let img = v.screenshot || v.snapshotImage || '';
    const drive = v.driveUrl || v.driveFolderUrl || '';

    if (!img && v.attemptId) {
      const sibling = await prisma.violationEvent.findFirst({
        where: {
          attemptId: v.attemptId,
          OR: [
            { screenshot: { not: '' } },
            { snapshotImage: { not: '' } }
          ]
        },
        select: { screenshot: true, snapshotImage: true },
        orderBy: { detectedAt: 'desc' }
      });

      if (sibling) {
        img = sibling.screenshot || sibling.snapshotImage || '';
      }
    }

    res.status(200).json({
      success: true,
      screenshot: img,
      snapshotImage: img,
      driveUrl: drive,
      proof: {
        screenshot: img,
        snapshotImage: img,
        driveUrl: drive
      }
    });
  } catch (err) {
    next(err);
  }
};

export const getResults = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawResults = await prisma.result.findMany({
      include: {
        candidate: { select: { id: true, name: true, email: true, status: true } },
        exam: { select: { id: true, title: true, duration: true } },
        attempt: { select: { id: true, startedAt: true, submittedAt: true, status: true, durationSeconds: true, expiresAt: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
    const results = rawResults.map((r) => withMongoId({
      ...r,
      candidateId: r.candidate ? withMongoId(r.candidate) : r.candidateId,
      examId: r.exam ? withMongoId(r.exam) : r.examId,
      attemptId: r.attempt ? withMongoId(r.attempt) : r.attemptId
    }));
    res.status(200).json({ success: true, results });
  } catch (err) {
    next(err);
  }
};

export const verifyResult = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const { status } = req.body;
    
    if (!['APPROVED', 'REJECTED'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }

    const existing = await prisma.result.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Result not found' });
    }

    const result = await prisma.result.update({ where: { id }, data: { status } });

    emailService.dispatch(
      Promise.all([
        prisma.user.findUnique({ where: { id: result.candidateId }, select: { name: true, email: true } }),
        prisma.exam.findUnique({ where: { id: result.examId }, select: { title: true } }),
      ]).then(([cand, ex]) => {
        if (cand?.email) {
          return emailService.sendResultVerifiedEmail(
            { name: cand.name, email: cand.email },
            ex?.title || 'Exam',
            {
              obtainedMarks: result.obtainedMarks,
              totalMarks: result.totalMarks,
              percentage: result.percentage || 0,
              pass: Boolean(result.pass),
              status: result.status,
            }
          );
        }
      })
    );

    res.status(200).json({ success: true, result: withMongoId(result) });
  } catch (err) {
    next(err);
  }
};

export const getDriveStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = googleDriveService.getDriveStatus();
    res.status(200).json({ success: true, ...status });
  } catch (err) {
    next(err);
  }
};

export const getDriveFiles = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = googleDriveService.getDriveStatus();
    const remoteFiles = await googleDriveService.listFilesFromGoogleDrive();

    const results = await prisma.result.findMany({
      include: {
        candidate: { select: { id: true, name: true, email: true } },
        exam: { select: { id: true, title: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    const violations = await prisma.violationEvent.findMany({
      include: {
        candidate: { select: { id: true, name: true, email: true } },
        attempt: { include: { exam: { select: { id: true, title: true } } } }
      },
      orderBy: [{ detectedAt: 'desc' }, { createdAt: 'desc' }]
    });

    const submissionFiles = results.map((r: any) => ({
      id: r.id,
      name: `[Exam-Answers]_${(r.candidate?.name || 'Candidate').replace(/\s+/g, '_')}_${(r.exam?.title || 'Exam').replace(/\s+/g, '_')}_Report.html`,
      category: 'Submissions',
      candidateName: r.candidate?.name || 'Candidate',
      candidateEmail: r.candidate?.email || 'N/A',
      examTitle: r.exam?.title || 'Exam',
      score: `${r.obtainedMarks}/${r.totalMarks} (${(r.percentage || 0).toFixed(1)}%)`,
      pass: r.pass,
      status: r.status,
      webViewLink: r.driveReportUrl || `https://drive.google.com/drive/folders/${status.linkedFolderId}?usp=sharing`,
      htmlReportUrl: `/api/admin/results/${r.id}/report-html`,
      jsonReportUrl: r.driveJsonUrl || null,
      createdAt: r.createdAt,
      mimeType: 'text/html',
      syncedToCloud: Boolean(r.driveReportUrl && !r.driveReportUrl.includes('folders/'))
    }));

    const violationFiles = violations
      .filter((v: any) => Boolean(v.screenshot || v.snapshotImage || v.driveUrl))
      .map((v: any) => {
        const candidateName = v.candidateName || v.candidate?.name || 'Candidate';
        const candidateEmail = v.candidateEmail || v.candidate?.email || 'N/A';
        const examTitle = v.examTitle || v.attempt?.exam?.title || 'Exam';
        const violationType = v.type || 'VIOLATION';
        return {
          id: v.id,
          name: `[Violation]_${candidateName.replace(/\s+/g, '_')}_${examTitle.replace(/\s+/g, '_')}_${violationType}_Proof.jpg`,
          category: 'Violations',
          candidateName,
          candidateEmail,
          examTitle,
          violationType,
          severity: v.severity,
          description: v.description,
          webViewLink: v.driveUrl || `https://drive.google.com/drive/folders/${status.linkedFolderId}?usp=sharing`,
          previewUrl: v.screenshot || v.snapshotImage,
          createdAt: v.detectedAt || v.createdAt,
          mimeType: 'image/jpeg',
          syncedToCloud: Boolean(v.driveUrl && !v.driveUrl.includes('folders/'))
        };
      });

    const allFiles = [...submissionFiles, ...violationFiles];

    res.status(200).json({
      success: true,
      folderId: status.linkedFolderId,
      folderUrl: status.folderUrl,
      isConfigured: status.isConfigured,
      remoteDriveFilesCount: remoteFiles.length,
      remoteFiles,
      summary: {
        total: allFiles.length,
        submissions: submissionFiles.length,
        violations: violationFiles.length,
      },
      files: allFiles
    });
  } catch (err) {
    next(err);
  }
};

export const syncPendingDriveProofs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const syncedCount = await googleDriveService.syncPendingLocalProofsToDrive();
    const status = googleDriveService.getDriveStatus();
    res.status(200).json({
      success: true,
      syncedCount,
      isConfigured: status.isConfigured,
      message: status.isConfigured
        ? `Successfully synchronized ${syncedCount} violation proof(s) to Google Drive folder ${status.linkedFolderId}.`
        : `Google Drive is not yet authorized. Violation proofs remain safely preserved in local Drive vault.`
    });
  } catch (err) {
    next(err);
  }
};

export const getCandidateAnswers = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);

    let result: any = await prisma.result.findFirst({
      where: { OR: [{ id }, { attemptId: id }] },
      include: {
        candidate: { select: { id: true, name: true, email: true, status: true, role: true } },
        exam: { select: { id: true, title: true, duration: true, description: true } }
      }
    });

    if (!result) {
      const attempt = await prisma.attempt.findUnique({ where: { id } });
      if (attempt) {
        try {
          const { evaluateAttempt } = require('./attemptController');
          await evaluateAttempt(attempt.id, attempt.candidateId);
          result = await prisma.result.findFirst({
            where: { attemptId: attempt.id },
            include: {
              candidate: { select: { id: true, name: true, email: true, status: true, role: true } },
              exam: { select: { id: true, title: true, duration: true, description: true } }
            }
          });
        } catch (e) {}
      }
    }

    if (!result) {
      return res.status(404).json({ success: false, message: 'Candidate examination result not found' });
    }

    const attempt = await prisma.attempt.findUnique({ where: { id: result.attemptId } });
    const candidate: any = result.candidate;
    const exam: any = result.exam;

    const [questions, answers, violations] = await Promise.all([
      prisma.question.findMany({ where: { examId: result.examId }, orderBy: { createdAt: 'asc' } }),
      prisma.answer.findMany({ where: { attemptId: result.attemptId } }),
      prisma.violationEvent.findMany({
        where: { attemptId: result.attemptId },
        select: { id: true, type: true, severity: true, description: true, detectedAt: true, actionTaken: true, hasScreenshot: true, driveUrl: true, driveFolderUrl: true, createdAt: true },
        orderBy: { detectedAt: 'desc' }
      })
    ]);

    const answersBreakdown = questions.map((q: any, idx: number) => {
      const ans = answers.find(a => a.questionId === q.id);
      const candidateSelectedAnswer = ans ? ans.selectedAnswer : null;
      const isAttempted = Boolean(ans && ans.selectedAnswer !== undefined && ans.selectedAnswer !== null && ans.selectedAnswer !== '');
      const isCorrect = ans ? (ans.isCorrect ?? (JSON.stringify(ans.selectedAnswer) === JSON.stringify(q.correctAnswer))) : false;

      return {
        questionNumber: idx + 1,
        questionId: q.id,
        questionText: q.text || `Question ${idx + 1}`,
        type: q.type || 'MCQ',
        imageUrl: q.imageUrl || undefined,
        options: q.options || [],
        marks: q.marks || 1,
        negativeMarks: q.negativeMarks || 0,
        marksAwarded: ans?.marksAwarded ?? (isCorrect ? (q.marks || 1) : 0),
        candidateSelectedAnswer,
        correctAnswer: q.correctAnswer,
        isCorrect,
        isAttempted,
        isMarkedForReview: ans?.isMarkedForReview || false,
        answeredAt: ans?.savedAt || ans?.createdAt || null
      };
    });

    const driveReportUrl = result.driveReportUrl || attempt?.driveReportUrl || 'https://drive.google.com/drive/folders/1P_3yKzFloiMrF8Pe1XFl9Lh-nqvPTit1?usp=sharing';
    const driveFolderUrl = result.driveFolderUrl || attempt?.driveFolderUrl || 'https://drive.google.com/drive/folders/1P_3yKzFloiMrF8Pe1XFl9Lh-nqvPTit1?usp=sharing';

    res.status(200).json({
      success: true,
      candidate: {
        id: candidate?.id,
        name: candidate?.name || 'Unknown Candidate',
        email: candidate?.email || 'N/A'
      },
      exam: {
        id: exam?.id,
        title: exam?.title || 'Examination',
        duration: exam?.duration || 0,
        totalMarks: result.totalMarks || 100
      },
      result: {
        id: result.id,
        attemptId: result.attemptId,
        obtainedMarks: result.obtainedMarks,
        totalMarks: result.totalMarks,
        percentage: result.percentage,
        pass: result.pass,
        correct: result.correct,
        wrong: result.wrong,
        unanswered: result.unanswered,
        totalQuestions: result.totalQuestions,
        riskScore: result.riskScore,
        violations: result.violations,
        timeTaken: result.timeTaken,
        status: result.status,
        driveReportUrl,
        driveFolderUrl,
        createdAt: result.createdAt
      },
      answers: answersBreakdown,
      violations: violations.map((v: any) => ({
        id: v.id,
        type: v.type,
        severity: v.severity,
        description: v.description,
        hasScreenshot: Boolean(v.hasScreenshot || v.screenshot),
        screenshot: v.screenshot || '',
        snapshotImage: v.screenshot || '',
        driveUrl: v.driveUrl || v.driveFolderUrl || '',
        detectedAt: v.detectedAt || v.createdAt
      }))
    });
  } catch (err) {
    next(err);
  }
};

export const getCandidateReportHtml = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);

    let result: any = await prisma.result.findFirst({
      where: { OR: [{ id }, { attemptId: id }] },
      include: {
        candidate: { select: { id: true, name: true, email: true } },
        exam: { select: { id: true, title: true, duration: true } }
      }
    });

    if (!result) {
      const attempt = await prisma.attempt.findUnique({ where: { id } });
      if (attempt) {
        try {
          const { evaluateAttempt } = require('./attemptController');
          await evaluateAttempt(attempt.id, attempt.candidateId);
          result = await prisma.result.findFirst({
            where: { attemptId: attempt.id },
            include: {
              candidate: { select: { id: true, name: true, email: true } },
              exam: { select: { id: true, title: true, duration: true } }
            }
          });
        } catch (e) {}
      }
    }

    if (!result) {
      return res.status(404).send('<h1>Examination Result Not Found</h1>');
    }

    const candidate: any = result.candidate;
    const exam: any = result.exam;
    const [questions, answers, violations] = await Promise.all([
      prisma.question.findMany({ where: { examId: result.examId }, orderBy: { createdAt: 'asc' } }),
      prisma.answer.findMany({ where: { attemptId: result.attemptId } }),
      prisma.violationEvent.findMany({
        where: { attemptId: result.attemptId },
        select: { id: true, type: true, severity: true, description: true, detectedAt: true, actionTaken: true, hasScreenshot: true, driveUrl: true, driveFolderUrl: true, createdAt: true },
        orderBy: { detectedAt: 'desc' }
      })
    ]);

    const answersBreakdown = questions.map((q: any, idx: number) => {
      const ans = answers.find(a => a.questionId === q.id);
      const candidateSelectedAnswer = ans ? ans.selectedAnswer : null;
      const isCorrect = ans ? (ans.isCorrect ?? (JSON.stringify(ans.selectedAnswer) === JSON.stringify(q.correctAnswer))) : false;

      return {
        questionNumber: idx + 1,
        questionId: q.id,
        questionText: q.text || `Question ${idx + 1}`,
        imageUrl: q.imageUrl || undefined,
        options: q.options || [],
        marks: q.marks || 1,
        candidateSelectedAnswer,
        correctAnswer: q.correctAnswer,
        isCorrect,
        answeredAt: ans?.savedAt || null
      };
    });

    const reportData = {
      candidate: {
        id: candidate?.id,
        name: candidate?.name || 'Candidate',
        email: candidate?.email || 'N/A'
      },
      examination: {
        id: exam?.id,
        title: exam?.title || 'Exam',
        duration: exam?.duration,
        totalMarks: result.totalMarks
      },
      evaluation: {
        totalQuestions: result.totalQuestions,
        attempted: result.attempted,
        correct: result.correct,
        wrong: result.wrong,
        unanswered: result.unanswered,
        obtainedMarks: result.obtainedMarks,
        percentage: result.percentage,
        passed: result.pass,
        timeTakenSeconds: result.timeTaken,
        riskScore: result.riskScore,
        violationsCount: result.violations
      },
      proctoringViolations: violations.map((v: any) => ({
        type: v.type,
        severity: v.severity,
        detectedAt: v.detectedAt || v.createdAt,
        description: v.description,
        screenshotUrl: v.screenshot || v.snapshotImage || null
      })),
      answersBreakdown
    };

    const html = googleDriveService.generateHtmlReport(reportData);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    next(err);
  }
};




