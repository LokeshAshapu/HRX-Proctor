import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middleware/authMiddleware';
import { AssignmentStatus } from '../models/Assignment';
import { AttemptStatus } from '../models/Attempt';
import { evaluateAttempt } from './attemptController';
import prisma, { withMongoId } from '../lib/prisma';

export const getAssignedExams = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

    const candidateId = req.user?.userId;
    if (!candidateId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const [candidateUser, assignments, results, attempts] = await Promise.all([
      prisma.user.findUnique({ where: { id: candidateId }, select: { name: true, email: true, role: true, status: true } }),
      prisma.assignment.findMany({ where: { candidateId }, include: { exam: true } }),
      prisma.result.findMany({ where: { candidateId }, orderBy: { createdAt: 'desc' } }),
      prisma.attempt.findMany({ where: { candidateId }, orderBy: { createdAt: 'desc' } })
    ]);

    const resultMap = new Map<string, any>();
    for (const r of results) {
      const examIdStr = r.examId ? r.examId.toString() : '';
      if (!resultMap.has(examIdStr)) {
        resultMap.set(examIdStr, r);
      }
    }

    const attemptsByExam = new Map<string, any[]>();
    for (const att of attempts) {
      const eId = att.examId ? att.examId.toString() : '';
      if (!attemptsByExam.has(eId)) {
        attemptsByExam.set(eId, []);
      }
      attemptsByExam.get(eId)!.push(att);
    }
    
    const formattedExams = assignments.map((a: any) => {
      const exam = a.exam as any;
      if (!exam) return null;
      const examIdStr = exam.id.toString();
      
      const examAttempts = attemptsByExam.get(examIdStr) || [];
      const attemptsCount = examAttempts.length;
      let allowedAttempts = Math.max(1, a.allowedAttempts || 1);

      // If assignment is PENDING and prior attempts exist, admin specifically authorized rewrite
      if (a.status === AssignmentStatus.PENDING && attemptsCount >= allowedAttempts) {
        allowedAttempts = attemptsCount + 1;
        prisma.assignment.update({ where: { id: a.id }, data: { allowedAttempts } }).catch(() => {});
      }

      const hasRemainingAttempts = attemptsCount < allowedAttempts;
      const canRewrite = attemptsCount > 0 && (hasRemainingAttempts || a.status === AssignmentStatus.PENDING);

      const resObj = resultMap.get(examIdStr);
      const hasResult = Boolean(resObj);

      // Check for finalized attempt
      const completedAttempt = examAttempts.find((att: any) => 
        ['SUBMITTED', 'AUTO_SUBMITTED', 'FORCE_SUBMITTED', 'COMPLETED', 'TERMINATED', 'INVALIDATED'].includes(att.status) ||
        att.submittedAt != null
      );

      // Check for active in-progress attempt that hasn't expired and hasn't been submitted
      const now = new Date();
      const activeAttempt = examAttempts.find((att: any) => 
        [AttemptStatus.IN_PROGRESS, AttemptStatus.PAUSED].includes(att.status) &&
        !att.submittedAt &&
        (!att.expiresAt || now < new Date(att.expiresAt))
      );

      // Candidate is strictly NOT completed if rewrite was authorized or assignment is PENDING
      const isCompleted = !canRewrite && !hasRemainingAttempts && a.status !== AssignmentStatus.PENDING && Boolean(
        completedAttempt || 
        hasResult ||
        a.status === AssignmentStatus.COMPLETED || 
        (attemptsCount >= allowedAttempts && attemptsCount > 0)
      );

      let status = 'PENDING';
      let resultStatus = resObj?.status || 'NONE';
      let attemptId = completedAttempt?.id?.toString() || examAttempts[0]?.id?.toString() || null;

      if (activeAttempt) {
        status = 'IN_PROGRESS';
        attemptId = activeAttempt.id.toString();
        resultStatus = 'NONE';
      } else if (isCompleted) {
        status = 'COMPLETED';
        resultStatus = resObj?.status || 'PENDING';

        if (a.status !== AssignmentStatus.COMPLETED) {
          prisma.assignment.updateMany({ where: { examId: exam.id, candidateId }, data: { status: AssignmentStatus.COMPLETED } }).catch(() => {});
        }
      } else {
        // Can take exam (first time or rewrite!)
        const isPublished = exam.status === 'PUBLISHED';
        const isStarted = !exam.startAt || now >= new Date(exam.startAt);
        status = (isPublished && isStarted) ? 'AVAILABLE' : 'PENDING';

        // If rewrite was granted, ensure Assignment status in DB is PENDING (not stuck in COMPLETED)
        if (a.status === AssignmentStatus.COMPLETED) {
          prisma.assignment.updateMany({ where: { examId: exam.id, candidateId }, data: { status: AssignmentStatus.PENDING } }).catch(() => {});
        }
      }

      return {
        id: exam.id,
        title: exam.title,
        duration: exam.duration,
        scheduledFor: a.scheduledAt || exam.startAt || exam.createdAt,
        status,
        canRewrite,
        resultStatus,
        attemptId,
        attemptsCount,
        allowedAttempts
      };
    }).filter(Boolean);

    res.status(200).json({ 
      success: true, 
      exams: formattedExams,
      candidateProfile: {
        name: candidateUser?.name || 'Candidate',
        email: candidateUser?.email || '',
        role: candidateUser?.role || 'CANDIDATE'
      }
    });
  } catch (err) {
    next(err);
  }
};

export const getExamDetails = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const examId = String(req.params.examId);
    const candidateId = req.user?.userId;
    if (!candidateId) return res.status(401).json({ success: false, message: 'Unauthorized' });
    
    const assignment = await prisma.assignment.findFirst({ where: { examId, candidateId } });
    if (!assignment) {
      return res.status(403).json({ success: false, message: 'Not assigned to this exam' });
    }

    const exam = await prisma.exam.findUnique({ where: { id: examId } });
    if (!exam) {
      return res.status(404).json({ success: false, message: 'Exam not found' });
    }

    // Check attempts for this exam
    const attempts = await prisma.attempt.findMany({ where: { candidateId, examId }, orderBy: { createdAt: 'desc' } });
    const attemptsCount = attempts.length;
    let allowedAttempts = Math.max(1, assignment.allowedAttempts || 1);

    // If assignment is PENDING and prior attempts exist, heal allowedAttempts for rewrite
    if (assignment.status === AssignmentStatus.PENDING && attemptsCount >= allowedAttempts) {
      allowedAttempts = attemptsCount + 1;
      prisma.assignment.update({ where: { id: assignment.id }, data: { allowedAttempts } }).catch(() => {});
    }

    const hasRemainingAttempts = attemptsCount < allowedAttempts;
    const canRewrite = attemptsCount > 0 && (hasRemainingAttempts || assignment.status === AssignmentStatus.PENDING);

    const completedAttempt = attempts.find((att: any) => 
      ['SUBMITTED', 'AUTO_SUBMITTED', 'FORCE_SUBMITTED', 'COMPLETED', 'TERMINATED', 'INVALIDATED'].includes(att.status) ||
      att.submittedAt != null
    );

    const now = new Date();
    const activeAttempt = attempts.find((att: any) => 
      [AttemptStatus.IN_PROGRESS, AttemptStatus.PAUSED].includes(att.status) &&
      !att.submittedAt &&
      (!att.expiresAt || now < new Date(att.expiresAt))
    );

    // It is ONLY completed if there are strictly NO remaining attempts, not canRewrite, and assignment is not PENDING
    const isCompleted = !canRewrite && !hasRemainingAttempts && assignment.status !== AssignmentStatus.PENDING && Boolean(
      completedAttempt || 
      assignment.status === AssignmentStatus.COMPLETED || 
      attemptsCount >= allowedAttempts
    );

    res.status(200).json({
      success: true,
      exam: {
        id: exam.id,
        title: exam.title,
        description: exam.description,
        instructions: exam.instructions,
        duration: exam.duration,
        startAt: exam.startAt,
        endAt: exam.endAt,
        status: isCompleted ? 'COMPLETED' : assignment.status,
        isCompleted,
        canRewrite,
        completedAttemptId: completedAttempt?.id?.toString() || attempts[0]?.id?.toString() || null,
        hasActiveAttempt: Boolean(activeAttempt),
        activeAttemptId: activeAttempt?.id?.toString() || null,
        attemptsUsed: attemptsCount,
        allowedAttempts
      }
    });
  } catch (err) {
    next(err);
  }
};

export const getAttemptResult = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const attemptId = String(req.params.attemptId);

    // 1. Try finding attempt by attemptId
    let attempt: any = await prisma.attempt.findUnique({ where: { id: attemptId } });

    // 2. Try finding result by attemptId or id
    let result: any = await prisma.result.findFirst({
      where: { OR: [{ attemptId }, { id: attemptId }] },
      include: { exam: { select: { id: true, title: true, duration: true, description: true, instructions: true } } }
    });

    // If attempt wasn't found by param, get it from result
    if (!attempt && result?.attemptId) {
      attempt = await prisma.attempt.findUnique({ where: { id: result.attemptId } });
    }

    // If result not found, but attempt exists, auto-evaluate attempt
    if (!result && attempt) {
      try {
        await evaluateAttempt(attempt.id.toString(), attempt.candidateId.toString());
        result = await prisma.result.findFirst({
          where: { attemptId: attempt.id },
          include: { exam: { select: { id: true, title: true, duration: true, description: true, instructions: true } } }
        });
      } catch (e) {
        console.warn('[Candidate] Auto-evaluate attempt error:', e);
      }
    }

    if (!result && !attempt) {
      return res.status(404).json({ success: false, message: 'Result not found for this attempt' });
    }

    const effectiveExamId = result?.exam?.id || result?.examId || attempt?.examId;
    const effectiveAttemptId = result?.attemptId || attempt?.id;

    // Results and detailed scores are delivered strictly via email, not displayed on the site
    return res.status(200).json({
      success: true,
      emailOnly: true,
      pendingReview: !result || result.status !== 'APPROVED',
      result: {
        id: result?.id || effectiveAttemptId,
        _id: result?.id || effectiveAttemptId,
        attemptId: effectiveAttemptId,
        examId: result?.exam ? withMongoId(result.exam) : effectiveExamId,
        status: result?.status || 'PENDING',
        createdAt: result?.createdAt || attempt?.submittedAt || new Date(),
      },
      answers: [],
    });
  } catch (err) {
    next(err);
  }
};
