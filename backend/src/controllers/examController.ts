import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { ExamStatus } from '../models/Exam';
import { AssignmentStatus } from '../models/Assignment';
import { Role } from '../models/User';
import { emailService } from '../services/emailService';
import prisma, { withMongoId } from '../lib/prisma';

async function notifyExamCandidates(
  examId: string | string[],
  candidateIds: Array<string | string[]>,
  action: (candidate: { name: string; email: string }, exam: any) => Promise<void>
) {
  const normalizedExamId = Array.isArray(examId) ? examId[0] : examId;
  const normalizedCandidateIds = candidateIds.map((c) => (Array.isArray(c) ? c[0] : c));
  const [exam, candidates] = await Promise.all([
    prisma.exam.findUnique({ where: { id: normalizedExamId }, select: { title: true, duration: true, startAt: true, endAt: true } }),
    prisma.user.findMany({ where: { id: { in: normalizedCandidateIds } }, select: { name: true, email: true } }),
  ]);
  if (!exam || candidates.length === 0) return;
  await Promise.all(
    candidates.map((c) => action({ name: c.name, email: c.email }, { ...exam, startWindow: exam.startAt, endWindow: exam.endAt }))
  );
}

const EMOJI_REGEX = /(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|\uD83C[\uDF00-\uDFFF]|\uD83D[\uDC00-\uDE4F]|\uD83D[\uDE80-\uDEFF]|[\u2600-\u26FF\u2700-\u27BF])/u;

export const createExam = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { title, description, instructions, duration, ...rest } = req.body;
    
    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Exam title is required.' });
    }
    if (title.trim().length > 250) {
      return res.status(400).json({ success: false, message: 'Exam title cannot exceed 250 characters.' });
    }
    if (EMOJI_REGEX.test(title)) {
      return res.status(400).json({ success: false, message: 'Emojis are not accepted in the exam creation form.' });
    }
    if (!/^[a-zA-Z]/.test(title.trim())) {
      return res.status(400).json({ success: false, message: 'Exam title must start with an alphabet letter (A-Z). Numbers and special characters are not accepted initially.' });
    }

    if (description && typeof description === 'string' && description.trim()) {
      if (description.trim().length > 250) {
        return res.status(400).json({ success: false, message: 'Exam description cannot exceed 250 characters.' });
      }
      if (EMOJI_REGEX.test(description)) {
        return res.status(400).json({ success: false, message: 'Emojis are not accepted in exam description.' });
      }
      if (!/^[a-zA-Z]/.test(description.trim())) {
        return res.status(400).json({ success: false, message: 'Exam description must start with an alphabet letter (A-Z). Numbers and special characters are not accepted initially.' });
      }
    }

    if (instructions && typeof instructions === 'string' && instructions.trim()) {
      if (instructions.trim().length > 250) {
        return res.status(400).json({ success: false, message: 'Exam guidelines & instructions cannot exceed 250 characters.' });
      }
      if (EMOJI_REGEX.test(instructions)) {
        return res.status(400).json({ success: false, message: 'Emojis are not accepted in guidelines & instructions.' });
      }
      if (!/^[a-zA-Z]/.test(instructions.trim())) {
        return res.status(400).json({ success: false, message: 'Exam guidelines & instructions must start with an alphabet letter (A-Z). Numbers and special characters are not accepted initially.' });
      }
    }

    const exam = await prisma.exam.create({
      data: {
        title: title.trim(),
        description: description ? description.trim() : '',
        instructions: instructions ? instructions.trim() : '',
        duration: Number(duration),
        startAt: rest.startAt ? new Date(rest.startAt) : null,
        endAt: rest.endAt ? new Date(rest.endAt) : null,
        attemptLimit: rest.attemptLimit ? Number(rest.attemptLimit) : 1,
        scoringRules: rest.scoringRules || { positiveMarks: 1, negativeMarks: 0 },
        resultVisibility: rest.resultVisibility || 'HIDDEN',
        proctoringConfig: rest.proctoringConfig || {
          cameraRequired: false,
          screenShareRequired: false,
          fullscreenRequired: false,
          tabSwitchPolicy: 'STRICT',
          networkGracePeriod: 300,
          recordingRetentionPeriod: 30
        },
        status: rest.status || ExamStatus.DRAFT,
      }
    });

    res.status(201).json({ success: true, message: 'Exam created successfully', exam: withMongoId(exam) });
  } catch (err) {
    next(err);
  }
};

export const getExams = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const exams = await prisma.exam.findMany({ orderBy: { createdAt: 'desc' } });
    res.status(200).json({ success: true, exams: withMongoId(exams) });
  } catch (err) {
    next(err);
  }
};

export const getExamById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const exam = await prisma.exam.findUnique({ where: { id } });
    if (!exam) return res.status(404).json({ success: false, message: 'Exam not found' });
    res.status(200).json({ success: true, exam: withMongoId(exam) });
  } catch (err) {
    next(err);
  }
};

export const updateExam = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const updateData = { ...req.body };

    const exam = await prisma.exam.findUnique({ where: { id } });
    if (!exam) {
      return res.status(404).json({ success: false, message: 'Exam not found' });
    }

    if (exam.status !== ExamStatus.DRAFT) {
      return res.status(400).json({ success: false, message: 'Only draft exams can be freely edited' });
    }

    if (updateData.title !== undefined) {
      if (!updateData.title || typeof updateData.title !== 'string' || !updateData.title.trim()) {
        return res.status(400).json({ success: false, message: 'Exam title is required.' });
      }
      if (updateData.title.trim().length > 250) {
        return res.status(400).json({ success: false, message: 'Exam title cannot exceed 250 characters.' });
      }
      if (EMOJI_REGEX.test(updateData.title)) {
        return res.status(400).json({ success: false, message: 'Emojis are not accepted in the exam title.' });
      }
      if (!/^[a-zA-Z]/.test(updateData.title.trim())) {
        return res.status(400).json({ success: false, message: 'Exam title must start with an alphabet letter (A-Z). Numbers and special characters are not accepted initially.' });
      }
      updateData.title = updateData.title.trim();
    }

    if (updateData.description !== undefined && typeof updateData.description === 'string' && updateData.description.trim()) {
      if (updateData.description.trim().length > 250) {
        return res.status(400).json({ success: false, message: 'Exam description cannot exceed 250 characters.' });
      }
      if (EMOJI_REGEX.test(updateData.description)) {
        return res.status(400).json({ success: false, message: 'Emojis are not accepted in exam description.' });
      }
      if (!/^[a-zA-Z]/.test(updateData.description.trim())) {
        return res.status(400).json({ success: false, message: 'Exam description must start with an alphabet letter (A-Z). Numbers and special characters are not accepted initially.' });
      }
      updateData.description = updateData.description.trim();
    }

    if (updateData.instructions !== undefined && typeof updateData.instructions === 'string' && updateData.instructions.trim()) {
      if (updateData.instructions.trim().length > 250) {
        return res.status(400).json({ success: false, message: 'Exam guidelines & instructions cannot exceed 250 characters.' });
      }
      if (EMOJI_REGEX.test(updateData.instructions)) {
        return res.status(400).json({ success: false, message: 'Emojis are not accepted in guidelines & instructions.' });
      }
      if (!/^[a-zA-Z]/.test(updateData.instructions.trim())) {
        return res.status(400).json({ success: false, message: 'Exam guidelines & instructions must start with an alphabet letter (A-Z). Numbers and special characters are not accepted initially.' });
      }
      updateData.instructions = updateData.instructions.trim();
    }

    delete updateData._id;
    delete updateData.id;
    if (updateData.duration !== undefined) updateData.duration = Number(updateData.duration);
    if (updateData.startAt) updateData.startAt = new Date(updateData.startAt);
    if (updateData.endAt) updateData.endAt = new Date(updateData.endAt);

    const updated = await prisma.exam.update({ where: { id }, data: updateData });

    res.status(200).json({ success: true, message: 'Exam updated', exam: withMongoId(updated) });
  } catch (err) {
    next(err);
  }
};

export const deleteExam = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.exam.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ success: false, message: 'Exam not found' });

    const [assignedBeforeDelete, attemptsBeforeDelete] = await Promise.all([
      prisma.assignment.findMany({ where: { examId: id }, select: { candidateId: true } }),
      prisma.attempt.findMany({ where: { examId: id }, select: { id: true } }),
    ]);
    const affectedCandidateIds = assignedBeforeDelete.map((a) => a.candidateId);

    // Deleting the Exam cascades in PostgreSQL to Questions, Assignments, Attempts, Results, Answers, ViolationEvents, Evidence, Recordings
    await prisma.exam.delete({ where: { id } });

    // Also remove local captured evidence photos & recordings for this exam
    const baseStorageDir = path.join(__dirname, '../../temp_storage');
    for (const att of attemptsBeforeDelete) {
      const evDir = path.join(baseStorageDir, 'evidence', att.id);
      if (fs.existsSync(evDir)) fs.rmSync(evDir, { recursive: true, force: true });
      const mergedFile = path.join(baseStorageDir, `merged_${att.id}.webm`);
      if (fs.existsSync(mergedFile)) fs.rmSync(mergedFile, { force: true });
    }
    const recDir = path.join(baseStorageDir, 'recordings', id);
    if (fs.existsSync(recDir)) fs.rmSync(recDir, { recursive: true, force: true });

    if (affectedCandidateIds.length > 0) {
      const affectedUsers = await prisma.user.findMany({
        where: { id: { in: affectedCandidateIds } },
        select: { id: true, name: true, email: true, role: true },
      });

      if (affectedUsers.length > 0) {
        emailService.dispatch(
          Promise.all(
            affectedUsers.map((u) => emailService.sendExamDeletedEmail({ name: u.name, email: u.email }, existing.title))
          ).then(() => undefined)
        );
      }

      // Delete candidate logins/emails that were provisioned for this exam and have no other assigned exams
      const orphanCandidates = await prisma.user.findMany({
        where: {
          id: { in: affectedCandidateIds },
          role: 'CANDIDATE',
          assignments: { none: {} },
        },
        select: { id: true },
      });
      if (orphanCandidates.length > 0) {
        await prisma.user.deleteMany({
          where: { id: { in: orphanCandidates.map((c) => c.id) }, role: 'CANDIDATE' },
        });
      }
    }

    res.status(200).json({ success: true, message: 'Exam deleted successfully' });
  } catch (err) {
    console.error(`[deleteExam] Error:`, err);
    next(err);
  }
};

export const publishExam = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const exam = await prisma.exam.findUnique({ where: { id } });
    
    if (!exam) {
      return res.status(404).json({ success: false, message: 'Exam not found' });
    }

    if (exam.status !== ExamStatus.DRAFT) {
      return res.status(400).json({ success: false, message: 'Only draft exams can be published' });
    }

    const updated = await prisma.exam.update({
      where: { id },
      data: { status: ExamStatus.PUBLISHED, version: exam.version + 1 }
    });

    res.status(200).json({ success: true, message: 'Exam published', exam: withMongoId(updated) });
    prisma.assignment
      .findMany({ where: { examId: id }, select: { candidateId: true } })
      .then((assigns) => {
        const ids = assigns.map((a) => a.candidateId);
        if (ids.length > 0) {
          return notifyExamCandidates(id, ids, (c, ex) =>
            emailService.sendExamPublishedEmail(c, { title: ex.title, durationMinutes: ex.duration })
          );
        }
      })
      .catch(() => {});
  } catch (err) {
    next(err);
  }
};

export const getExamStats = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const exams = await prisma.exam.findMany({
      select: { id: true, title: true, duration: true, status: true },
      orderBy: { createdAt: 'desc' }
    });

    const examIds = exams.map((e) => e.id);
    const [attempts, assignments] = await Promise.all([
      prisma.attempt.findMany({
        where: { examId: { in: examIds } },
        select: { examId: true, candidateId: true, status: true, startedAt: true, submittedAt: true },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.assignment.findMany({
        where: { examId: { in: examIds } },
        select: { examId: true, candidateId: true, status: true }
      })
    ]);

    const statsMap = new Map<string, {
      examId: string;
      examTitle: string;
      duration: number;
      examStatus: string;
      total: number;
      inProgress: number;
      submitted: number;
      forceSubmitted: number;
      terminated: number;
      assigned: number;
    }>();

    for (const exam of exams) {
      statsMap.set(exam.id, {
        examId: exam.id,
        examTitle: exam.title,
        duration: exam.duration,
        examStatus: exam.status,
        total: 0,
        inProgress: 0,
        submitted: 0,
        forceSubmitted: 0,
        terminated: 0,
        assigned: 0
      });
    }

    const processedCandidateExamPairs = new Set<string>();

    for (const att of attempts) {
      const eId = att.examId?.toString();
      const cId = att.candidateId?.toString();
      if (!eId || !statsMap.has(eId)) continue;

      const key = `${eId}_${cId}`;
      if (processedCandidateExamPairs.has(key)) continue;
      processedCandidateExamPairs.add(key);

      const entry = statsMap.get(eId)!;
      entry.total++;

      const s = (att.status || '').toUpperCase();
      if (s === 'TERMINATED') {
        entry.terminated++;
      } else if (s === 'FORCE_SUBMITTED' || s === 'FORCEFULLY_SUBMITTED') {
        entry.forceSubmitted++;
      } else if (s === 'SUBMITTED' || s === 'AUTO_SUBMITTED' || s === 'COMPLETED') {
        entry.submitted++;
      } else if (s === 'IN_PROGRESS' || s === 'PAUSED' || s === 'LOCKED') {
        entry.inProgress++;
      } else {
        entry.assigned++;
      }
    }

    for (const assign of assignments) {
      const eId = assign.examId?.toString();
      const cId = assign.candidateId?.toString();
      if (!eId || !statsMap.has(eId)) continue;

      const key = `${eId}_${cId}`;
      if (processedCandidateExamPairs.has(key)) continue;
      processedCandidateExamPairs.add(key);

      const entry = statsMap.get(eId)!;
      entry.total++;
      entry.assigned++;
    }

    const stats = Array.from(statsMap.values());

    const totals = stats.reduce((acc, curr) => ({
      total: acc.total + curr.total,
      inProgress: acc.inProgress + curr.inProgress,
      submitted: acc.submitted + curr.submitted,
      forceSubmitted: acc.forceSubmitted + curr.forceSubmitted,
      terminated: acc.terminated + curr.terminated,
      assigned: acc.assigned + curr.assigned
    }), { total: 0, inProgress: 0, submitted: 0, forceSubmitted: 0, terminated: 0, assigned: 0 });

    res.status(200).json({ success: true, stats, totals });
  } catch (err) {
    next(err);
  }
};

export const getExamCandidates = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const examId = String(req.params.id);
    const assignments = await prisma.assignment.findMany({
      where: { examId },
      include: { candidate: { select: { id: true, name: true, email: true, status: true } } }
    });

    const attempts = await prisma.attempt.findMany({
      where: { examId },
      select: { candidateId: true, status: true, score: true, percentage: true, submittedAt: true, startedAt: true },
      orderBy: { createdAt: 'desc' }
    });
    const attemptMap = new Map<string, any>();
    for (const att of attempts) {
      const cId = att.candidateId?.toString();
      if (cId && !attemptMap.has(cId)) {
        attemptMap.set(cId, att);
      }
    }

    const candidatesWithAttemptStatus = assignments.map((a: any) => {
      const cId = a.candidateId?.toString();
      const att = cId ? attemptMap.get(cId) : null;
      return withMongoId({
        ...a,
        candidateId: a.candidate ? withMongoId(a.candidate) : a.candidateId,
        attemptStatus: att ? att.status : 'ASSIGNED',
        score: att?.score,
        percentage: att?.percentage,
        submittedAt: att?.submittedAt,
        startedAt: att?.startedAt
      });
    });

    res.status(200).json({ success: true, candidates: candidatesWithAttemptStatus });
  } catch (err) {
    next(err);
  }
};

export const assignCandidate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const examId = String(req.params.id);
    const { candidateId, scheduledAt, allowedAttempts } = req.body;

    let assignment = await prisma.assignment.findFirst({ where: { examId, candidateId } });
    if (assignment) {
      const currentAttempts = await prisma.attempt.count({
        where: { OR: [{ assignmentId: assignment.id }, { candidateId, examId }] }
      });
      assignment = await prisma.assignment.update({
        where: { id: assignment.id },
        data: {
          allowedAttempts: Math.max(assignment.allowedAttempts || 1, currentAttempts) + 1,
          status: AssignmentStatus.PENDING,
          ...(scheduledAt ? { scheduledAt: new Date(scheduledAt) } : {})
        }
      });
      emailService.dispatch(
        notifyExamCandidates(examId, [candidateId], (c, ex) =>
          emailService.sendExamRewriteAllowedEmail(c, ex.title)
        )
      );
      return res.status(200).json({ 
        success: true, 
        message: 'Candidate re-assigned and authorized for new examination session', 
        assignment: withMongoId(assignment)
      });
    }

    const priorAttempts = await prisma.attempt.count({ where: { candidateId, examId } });
    const initialAllowed = Math.max(allowedAttempts || 1, priorAttempts + 1);

    assignment = await prisma.assignment.create({
      data: {
        examId,
        candidateId,
        scheduledAt: scheduledAt ? new Date(scheduledAt) : new Date(),
        allowedAttempts: initialAllowed,
        status: AssignmentStatus.PENDING
      }
    });
    
    emailService.dispatch(
      notifyExamCandidates(examId, [candidateId], (c, ex) =>
        emailService.sendExamAssignedEmail(c, {
          title: ex.title,
          durationMinutes: ex.duration,
          startWindow: ex.startWindow,
          endWindow: ex.endWindow,
        })
      )
    );
    res.status(201).json({ success: true, message: 'Candidate assigned', assignment: withMongoId(assignment) });
  } catch (err) {
    next(err);
  }
};

export const assignAllCandidates = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const examId = String(req.params.id);
    const { candidateIds, scheduledAt, allowedAttempts } = req.body;

    let targetIds: string[] = [];

    if (Array.isArray(candidateIds) && candidateIds.length > 0) {
      targetIds = candidateIds.map((id: any) => id.toString());
    } else {
      const candidates = await prisma.user.findMany({ where: { role: Role.CANDIDATE }, select: { id: true } });
      targetIds = candidates.map((c) => c.id);
    }

    if (targetIds.length === 0) {
      return res.status(200).json({ success: true, message: 'No candidates available to assign', count: 0 });
    }

    const existingAssignments = await prisma.assignment.findMany({
      where: { examId, candidateId: { in: targetIds } }
    });

    const existingCandidateIds = new Set(existingAssignments.map((a) => a.candidateId));

    for (const exAssign of existingAssignments) {
      if (exAssign.status === AssignmentStatus.COMPLETED || exAssign.status === AssignmentStatus.EXPIRED) {
        const currentAttempts = await prisma.attempt.count({
          where: { OR: [{ assignmentId: exAssign.id }, { candidateId: exAssign.candidateId, examId }] }
        });
        await prisma.assignment.update({
          where: { id: exAssign.id },
          data: {
            allowedAttempts: Math.max(exAssign.allowedAttempts || 1, currentAttempts) + 1,
            status: AssignmentStatus.PENDING,
            ...(scheduledAt ? { scheduledAt: new Date(scheduledAt) } : {})
          }
        });
      }
    }

    const newCandidateIds = targetIds.filter((id) => !existingCandidateIds.has(id));

    if (newCandidateIds.length > 0) {
      const assignmentsToInsert = [];
      for (const candidateId of newCandidateIds) {
        const priorAttempts = await prisma.attempt.count({ where: { candidateId, examId } });
        assignmentsToInsert.push({
          examId,
          candidateId,
          scheduledAt: scheduledAt ? new Date(scheduledAt) : new Date(),
          allowedAttempts: Math.max(allowedAttempts || 1, priorAttempts + 1),
          status: AssignmentStatus.PENDING
        });
      }
      await prisma.assignment.createMany({ data: assignmentsToInsert, skipDuplicates: true });
    }

    res.status(200).json({
      success: true,
      message: `Successfully processed ${targetIds.length} candidate(s) for this exam`,
      count: targetIds.length
    });
    emailService.dispatch(
      notifyExamCandidates(examId, targetIds, (c, ex) =>
        emailService.sendExamAssignedEmail(c, {
          title: ex.title,
          durationMinutes: ex.duration,
          startWindow: ex.startWindow,
          endWindow: ex.endWindow,
        })
      )
    );
  } catch (err) {
    next(err);
  }
};

export const unassignCandidate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const examId = String(req.params.id);
    const candidateId = String(req.params.candidateId);
    const deleted = await prisma.assignment.deleteMany({ where: { examId, candidateId } });
    if (deleted.count === 0) {
      return res.status(404).json({ success: false, message: 'Assignment not found' });
    }
    res.status(200).json({ success: true, message: 'Candidate unassigned' });
    emailService.dispatch(
      notifyExamCandidates(examId, [candidateId], (c, ex) =>
        emailService.sendExamUnassignedEmail(c, ex.title)
      )
    );
  } catch (err) {
    next(err);
  }
};

export const allowRewriteAll = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const assignments = await prisma.assignment.findMany({ where: { examId: id } });
    
    for (const assignment of assignments) {
      const currentAttempts = await prisma.attempt.count({
        where: { OR: [{ assignmentId: assignment.id }, { candidateId: assignment.candidateId, examId: assignment.examId }] }
      });
      await prisma.assignment.update({
        where: { id: assignment.id },
        data: {
          allowedAttempts: Math.max(assignment.allowedAttempts || 1, currentAttempts) + 1,
          status: AssignmentStatus.PENDING
        }
      });
    }
    
    res.status(200).json({ success: true, message: `Granted rewrite to ${assignments.length} candidates` });
    const rewriteIds = assignments.map((a) => a.candidateId);
    if (rewriteIds.length > 0) {
      emailService.dispatch(
        notifyExamCandidates(id, rewriteIds, (c, ex) =>
          emailService.sendExamRewriteAllowedEmail(c, ex.title)
        )
      );
    }
  } catch (err) {
    next(err);
  }
};

export const allowRewrite = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const candidateId = String(req.params.candidateId);
    
    let assignment = await prisma.assignment.findFirst({ where: { examId: id, candidateId } });
    if (!assignment) {
      assignment = await prisma.assignment.create({
        data: {
          examId: id,
          candidateId,
          scheduledAt: new Date(),
          allowedAttempts: 1,
          status: AssignmentStatus.PENDING
        }
      });
    }
    
    const currentAttempts = await prisma.attempt.count({
      where: { OR: [{ assignmentId: assignment.id }, { candidateId: assignment.candidateId, examId: assignment.examId }] }
    });
    await prisma.assignment.update({
      where: { id: assignment.id },
      data: {
        allowedAttempts: Math.max(assignment.allowedAttempts || 1, currentAttempts) + 1,
        status: AssignmentStatus.PENDING
      }
    });
    emailService.dispatch(
      notifyExamCandidates(id, [candidateId], (c, ex) =>
        emailService.sendExamRewriteAllowedEmail(c, ex.title)
      )
    );
    res.status(200).json({ success: true, message: 'Granted rewrite to candidate' });
  } catch (err) {
    next(err);
  }
};
