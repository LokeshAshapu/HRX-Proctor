import { Request, Response, NextFunction } from 'express';
import { AttemptStatus } from '../models/Attempt';
import { AssignmentStatus } from '../models/Assignment';
import { googleDriveService } from '../services/googleDriveService';
import { AuthRequest } from '../middleware/authMiddleware';
import { getIO, markAttemptAsSubmitted, isAttemptMarkedSubmitted } from '../sockets/proctorSocket';
import { emailService } from '../services/emailService';
import { runCodingTestCases, CodingTestCase } from '../services/codeRunnerService';
import prisma, { withMongoId } from '../lib/prisma';

export const startAttempt = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const examId = String(req.params.examId);
    const candidateId = req.user?.userId;
    if (!candidateId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const user = await prisma.user.findUnique({ where: { id: candidateId } });
    if (!user || user.status !== 'APPROVED') {
      return res.status(403).json({ success: false, message: 'Your account is pending Admin approval. Please wait.' });
    }

    const assignment = await prisma.assignment.findFirst({ where: { examId, candidateId } });
    if (!assignment) {
      return res.status(403).json({ success: false, message: 'Valid assignment not found' });
    }
    
    const exam = await prisma.exam.findUnique({ where: { id: examId } });
    if (!exam || exam.status !== 'PUBLISHED') {
      return res.status(404).json({ success: false, message: 'Exam not found or not published' });
    }

    const now = new Date();
    if (exam.startAt && now < exam.startAt) {
      return res.status(403).json({ success: false, message: 'Exam has not started yet' });
    }
    if (exam.endAt && now > exam.endAt) {
      return res.status(403).json({ success: false, message: 'Exam has ended' });
    }

    const attempts = await prisma.attempt.findMany({
      where: { OR: [{ assignmentId: assignment.id }, { candidateId, examId }] },
      orderBy: { createdAt: 'desc' }
    });
    let allowedAttempts = Math.max(1, assignment.allowedAttempts || 1);

    if (assignment.status === AssignmentStatus.PENDING && attempts.length >= allowedAttempts) {
      allowedAttempts = attempts.length + 1;
      await prisma.assignment.update({ where: { id: assignment.id }, data: { allowedAttempts } });
    }

    if (attempts.length >= allowedAttempts && (assignment.status === AssignmentStatus.COMPLETED || assignment.status === AssignmentStatus.EXPIRED)) {
      return res.status(403).json({ success: false, message: 'Assignment is completed or expired' });
    }

    const activeAttempt = attempts.find(att => 
      [AttemptStatus.IN_PROGRESS, AttemptStatus.PAUSED].includes(att.status as any) &&
      !att.submittedAt &&
      (!att.expiresAt || now < att.expiresAt)
    );
    if (activeAttempt) {
      return res.status(200).json({ 
        success: true, 
        message: 'Resuming existing active session.', 
        attempt: withMongoId(activeAttempt),
        isResume: true 
      });
    }

    if (attempts.length >= allowedAttempts) {
      const target = attempts[0];
      return res.status(403).json({ 
        success: false, 
        message: 'Attempt limit reached. You have already completed all allowed attempts for this examination.',
        isCompleted: true,
        attemptId: target?.id || null
      });
    }

    const attempt = await prisma.attempt.create({
      data: {
        examId,
        candidateId,
        assignmentId: assignment.id,
        examVersion: exam.version,
        startedAt: now,
        durationSeconds: exam.duration * 60,
        expiresAt: new Date(now.getTime() + exam.duration * 60 * 1000),
        status: AttemptStatus.IN_PROGRESS
      }
    });

    await prisma.assignment.update({ where: { id: assignment.id }, data: { status: AssignmentStatus.ACTIVE } });

    emailService.dispatch(
      prisma.user.findUnique({ where: { id: candidateId }, select: { name: true, email: true } }).then((cand) => {
        if (cand?.email) {
          return emailService.sendAttemptStartedEmail({ name: cand.name, email: cand.email }, exam.title);
        }
      })
    );

    res.status(201).json({ success: true, attempt: withMongoId(attempt) });
  } catch (err) {
    next(err);
  }
};

export const getAttempt = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const attemptId = String(req.params.attemptId);
    const candidateId = req.user?.userId;
    if (!candidateId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const attempt = await prisma.attempt.findFirst({ where: { id: attemptId, candidateId } });
    if (!attempt) return res.status(404).json({ success: false, message: 'Attempt not found' });

    const [exam, questions, answers] = await Promise.all([
      prisma.exam.findUnique({ where: { id: attempt.examId } }),
      prisma.question.findMany({
        where: { examId: attempt.examId },
        select: {
          id: true, examId: true, questionBankId: true, type: true, text: true,
          imageUrl: true, options: true, marks: true, negativeMarks: true,
          category: true, topic: true, difficulty: true, explanation: true,
          status: true, createdAt: true, updatedAt: true
        }
      }),
      prisma.answer.findMany({ where: { attemptId } })
    ]);

    if (!exam) return res.status(404).json({ success: false, message: 'Exam not found' });

    // Deterministic per-attempt shuffle (consistent across page refreshes, unique per attempt)
    const seededShuffle = <T,>(arr: T[], seedStr: string): T[] => {
      const copy = [...arr];
      let h = 2166136261;
      for (let i = 0; i < seedStr.length; i++) {
        h ^= seedStr.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      for (let i = copy.length - 1; i > 0; i--) {
        h += 0x6d2b79f5;
        let t = Math.imul(h ^ (h >>> 15), 1 | h);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        const rnd = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        const j = Math.floor(rnd * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    const shuffledQuestions = seededShuffle(questions, attemptId).map((q: any) => {
      const qType = String(q.type || '').toUpperCase();
      if (
        (qType === 'SINGLE_CHOICE' || qType === 'MULTIPLE_CHOICE') &&
        Array.isArray(q.options) &&
        q.options.length > 1
      ) {
        return { ...q, options: seededShuffle(q.options, `${attemptId}:${q.id}`) };
      }
      return q;
    });

    res.status(200).json({
      success: true,
      attempt: withMongoId(attempt),
      exam: withMongoId(exam),
      questions: withMongoId(shuffledQuestions),
      answers: withMongoId(answers)
    });
  } catch (err) {
    next(err);
  }
};

export const saveAnswer = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const attemptId = String(req.params.attemptId);
    const { questionId, answerValue, isMarkedForReview } = req.body;
    const candidateId = req.user?.userId;
    if (!candidateId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const attempt = await prisma.attempt.findFirst({ where: { id: attemptId, candidateId } });
    if (!attempt) {
      return res.status(404).json({ success: false, message: 'Attempt not found' });
    }
    
    if (attempt.status !== AttemptStatus.IN_PROGRESS) {
      return res.status(403).json({ success: false, message: `Cannot save answer. Status is ${attempt.status}` });
    }

    // Strict Backend Timer Check
    const now = new Date();
    if (attempt.expiresAt && now > attempt.expiresAt) {
      if (attempt.status === AttemptStatus.IN_PROGRESS || attempt.status === AttemptStatus.PAUSED) {
        await prisma.attempt.update({
          where: { id: attempt.id },
          data: { status: AttemptStatus.AUTO_SUBMITTED, submittedAt: now }
        });

        await prisma.assignment.updateMany({
          where: { id: attempt.assignmentId },
          data: { status: AssignmentStatus.COMPLETED }
        });

        await evaluateAttempt(attemptId, candidateId);
      }
      return res.status(200).json({ success: true, message: 'Exam time expired. Attempt auto-submitted.' });
    }

    // SEC-21: Verify question belongs to the exam
    const question = await prisma.question.findFirst({ where: { id: questionId, examId: attempt.examId } });
    if (!question) {
      return res.status(400).json({ success: false, message: 'Invalid question for this exam' });
    }

    await prisma.answer.upsert({
      where: { attemptId_questionId: { attemptId, questionId } },
      update: {
        selectedAnswer: answerValue ?? null,
        savedAt: now,
        ...(isMarkedForReview !== undefined ? { isMarkedForReview: Boolean(isMarkedForReview) } : {})
      },
      create: {
        attemptId,
        questionId,
        selectedAnswer: answerValue ?? null,
        isMarkedForReview: Boolean(isMarkedForReview),
        savedAt: now
      }
    });

    res.status(200).json({ success: true, message: 'Answer saved' });
  } catch (err) {
    next(err);
  }
};

export const submitAttempt = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const attemptId = String(req.params.attemptId);
    const candidateId = req.user?.userId;
    if (!candidateId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    if (attemptId) {
      markAttemptAsSubmitted(attemptId, String(candidateId));
    }

    const attempt = await prisma.attempt.findFirst({ where: { id: attemptId, candidateId } });
    if (!attempt) {
      return res.status(404).json({ success: false, message: 'Attempt not found' });
    }

    const { isTermination, status: requestedStatus, reason } = req.body || {};

    if (attempt.status === AttemptStatus.SUBMITTED || attempt.status === AttemptStatus.AUTO_SUBMITTED || attempt.status === AttemptStatus.TERMINATED) {
      return res.status(200).json({ success: true, message: 'Exam already finalized and submitted' });
    }

    if (![AttemptStatus.IN_PROGRESS, AttemptStatus.PAUSED].includes(attempt.status as any)) {
       return res.status(403).json({ success: false, message: 'Attempt already finalized' });
    }

    const now = new Date();
    const isTimerExpired = Boolean(attempt.expiresAt && now > attempt.expiresAt);
    const finalStatus = (isTermination || requestedStatus === 'TERMINATED')
      ? AttemptStatus.TERMINATED
      : (isTimerExpired ? AttemptStatus.AUTO_SUBMITTED : AttemptStatus.SUBMITTED);

    const updatedAttempt = await prisma.attempt.update({
      where: { id: attemptId },
      data: { status: finalStatus, submittedAt: now }
    });

    await prisma.assignment.updateMany({
      where: { examId: attempt.examId, candidateId },
      data: { status: AssignmentStatus.COMPLETED }
    });

    await evaluateAttempt(attemptId, candidateId);

    const refreshedAttempt = await prisma.attempt.findUnique({ where: { id: attemptId } }) || updatedAttempt;

    try {
      const io = getIO();
      if (io) {
        const payload = {
          attemptId: refreshedAttempt.id,
          candidateId: candidateId.toString(),
          examId: refreshedAttempt.examId,
          status: refreshedAttempt.status,
          submittedAt: now,
          score: refreshedAttempt.score,
          percentage: refreshedAttempt.percentage,
          resultStatus: refreshedAttempt.resultStatus || 'PENDING',
          reason: reason || (isTermination ? 'Terminated due to prohibited device infractions' : 'Exam finalized and submitted')
        };
        io.to('proctors').emit('attempt:status_change', payload);
        io.emit('attempt:status_change', payload);
        io.to('proctors').emit('candidate:status_update', {
          candidateId: candidateId.toString(),
          status: 'SUBMITTED',
          attemptId: refreshedAttempt.id
        });
      }
    } catch (sErr) {}

    res.status(200).json({ 
      success: true, 
      message: refreshedAttempt.status === AttemptStatus.TERMINATED
        ? 'Exam terminated due to violation policy'
        : (isTimerExpired ? 'Exam timer completed. Exam automatically submitted.' : 'Exam submitted successfully')
    });

    emailService.dispatch(
      Promise.all([
        prisma.user.findUnique({ where: { id: candidateId }, select: { name: true, email: true } }),
        prisma.exam.findUnique({ where: { id: attempt.examId }, select: { title: true } }),
        prisma.result.findFirst({ where: { attemptId } }),
      ]).then(([cand, ex, resDoc]) => {
        if (cand?.email) {
          return emailService.sendAttemptSubmittedEmail(
            { name: cand.name, email: cand.email },
            ex?.title || 'Exam',
            {
              obtainedMarks: resDoc?.obtainedMarks ?? 0,
              totalMarks: resDoc?.totalMarks ?? 0,
              percentage: resDoc?.percentage ?? 0,
              pass: Boolean(resDoc?.pass),
              status: resDoc?.status || refreshedAttempt.status,
            }
          );
        }
      })
    );
  } catch (err) {
    next(err);
  }
};

// Helper to clean and normalize strings for matching
function cleanAnswerValue(val: any): string {
  if (val === null || val === undefined) return '';
  let str = String(val).trim().toLowerCase();
  // Strip outer quotes
  str = str.replace(/^["']|["']$/g, '');
  // Strip latex markers like $, \
  str = str.replace(/\$/g, '').replace(/\\/g, '');
  // Collapse whitespace
  str = str.replace(/\s+/g, ' ').trim();
  return str;
}

// Extract canonical representation tokens from an option or answer
function extractTokens(val: any): string[] {
  const cleaned = cleanAnswerValue(val);
  if (!cleaned) return [];
  const tokens = new Set<string>([cleaned]);

  // If formatted like "(B) 800" or "B) 800" or "B. 800" or "B - 800"
  const prefixMatch = cleaned.match(/^\(?([a-z0-9])\)?[.\s\-:]+(.*)$/);
  if (prefixMatch) {
    tokens.add(prefixMatch[1]); // option letter e.g. "b"
    const rest = cleanAnswerValue(prefixMatch[2]);
    if (rest) tokens.add(rest); // option content e.g. "800"
  }

  return Array.from(tokens);
}

// Compare candidate answer with correct answer considering option structure
function isSingleAnswerMatch(q: any, candidateVal: any, correctVal: any): boolean {
  if (candidateVal === null || candidateVal === undefined) return false;
  if (correctVal === null || correctVal === undefined) return false;

  const candidateTokens = extractTokens(candidateVal);
  const correctTokens = extractTokens(correctVal);

  // 1. Direct token overlap (e.g. "800" === "800", or "b" === "b", or "true" === "true")
  for (const cToken of candidateTokens) {
    for (const corrToken of correctTokens) {
      if (cToken === corrToken) return true;
    }
  }

  // 2. Check if both refer to the same option in q.options
  if (Array.isArray(q.options) && q.options.length > 0) {
    for (let idx = 0; idx < q.options.length; idx++) {
      const opt = q.options[idx];
      const optLetter = String.fromCharCode(97 + idx); // 'a', 'b', 'c', 'd'

      const optTokens = new Set<string>([
        optLetter
      ]);

      if (typeof opt === 'string' || typeof opt === 'number') {
        extractTokens(opt).forEach(t => optTokens.add(t));
      } else if (typeof opt === 'object' && opt !== null) {
        if (opt.id) extractTokens(opt.id).forEach(t => optTokens.add(t));
        if (opt.text) extractTokens(opt.text).forEach(t => optTokens.add(t));
        if (opt.value) extractTokens(opt.value).forEach(t => optTokens.add(t));
        if (opt.title) extractTokens(opt.title).forEach(t => optTokens.add(t));
      }

      // Check if correctVal points to this option
      const correctMatchesThisOpt = correctTokens.some(t => optTokens.has(t));
      // Check if candidateVal points to this option
      const candidateMatchesThisOpt = candidateTokens.some(t => optTokens.has(t));

      if (correctMatchesThisOpt && candidateMatchesThisOpt) {
        return true;
      }
    }
  }

  return false;
}

const STOPWORDS = new Set([
  'the', 'is', 'a', 'an', 'of', 'to', 'in', 'for', 'and', 'or', 'that', 'this',
  'it', 'with', 'as', 'on', 'at', 'by', 'from', 'be', 'are', 'was', 'were',
  'which', 'what', 'how', 'when', 'where', 'why', 'can', 'will', 'has', 'have',
  'had', 'do', 'does', 'did', 'but', 'if', 'so', 'than', 'then', 'also', 'into',
  'about', 'their', 'they', 'them', 'there', 'these', 'those', 'your', 'our',
  'we', 'you', 'its', 'being', 'been', 'such', 'more', 'most', 'very',
]);

const TECH_SYNONYMS: Array<[RegExp, string]> = [
  [/\bjs\b/g, 'javascript'],
  [/\bts\b/g, 'typescript'],
  [/\bdb\b/g, 'database'],
  [/\bos\b/g, 'operating system'],
  [/\boop\b/g, 'object oriented'],
  [/\bapi\b/g, 'application programming interface'],
  [/\bcpu\b/g, 'processor'],
  [/\bram\b/g, 'memory'],
  [/\bsql\b/g, 'structured query language'],
  [/\bhtml\b/g, 'hypertext markup language'],
  [/\bcss\b/g, 'cascading style sheets'],
];

const NEGATION_REGEX =
  /\b(not|never|no|neither|nor|cannot|cant|can't|dont|don't|doesnt|doesn't|isnt|isn't|arent|aren't|wasnt|wasn't|werent|weren't|wont|won't|wouldnt|wouldn't|shouldnt|shouldn't)\b/g;

function normalizeAliases(text: string): string {
  let out = cleanAnswerValue(text);
  for (const [pattern, expansion] of TECH_SYNONYMS) {
    if (pattern.test(out)) {
      out = `${out} ${expansion}`;
    }
  }
  return out;
}

function countNegations(text: string): number {
  const matches = cleanAnswerValue(text).match(NEGATION_REGEX);
  return matches ? matches.length : 0;
}

function stemWord(word: string): string {
  if (word.length <= 3) return word;
  return word
    .replace(/ies$/, 'y')
    .replace(/(ing|tion|ment|ness|ity)$/, '')
    .replace(/(ed|es|ly)$/, '')
    .replace(/s$/, '');
}

function tokenizeContent(text: string): string[] {
  const cleaned = normalizeAliases(text).replace(/[^a-z0-9\s]/g, ' ');
  return cleaned
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(stemWord)
    .filter(Boolean);
}

// Local zero-API-key evaluator for paragraph / sentence-based questions
// Supports: negation polarity guard, '|' OR-synonym syntax, tech aliases, and spam/length guard
function evaluateLongTextAnswer(
  candidateAns: any,
  correctVal: any,
  qMarks: number
): { isCorrect: boolean; marksAwarded: number } {
  const cleanCand = cleanAnswerValue(candidateAns);
  const cleanCorr = cleanAnswerValue(correctVal);
  if (!cleanCand || !cleanCorr) return { isCorrect: false, marksAwarded: 0 };

  const expandedCand = normalizeAliases(cleanCand);
  const candTokens = tokenizeContent(cleanCand);
  const candSet = new Set(candTokens);

  // Keyword mode (comma-separated concepts/phrases, with optional '|' OR-synonyms)
  if (cleanCorr.includes(',')) {
    const keywords = cleanCorr.split(',').map((k) => k.trim()).filter(Boolean);
    if (keywords.length === 0) return { isCorrect: false, marksAwarded: 0 };

    let matched = 0;
    for (const kwGroup of keywords) {
      const alternatives = kwGroup.split('|').map((a) => a.trim()).filter(Boolean);
      const groupMatched = alternatives.some((alt) => {
        const expandedAlt = normalizeAliases(alt);
        if (expandedCand.includes(alt) || expandedCand.includes(expandedAlt)) return true;
        const altTokens = tokenizeContent(alt);
        return altTokens.length > 0 && altTokens.every((t) => candSet.has(t));
      });
      if (groupMatched) matched++;
    }

    const ratio = matched / keywords.length;
    if (ratio >= 0.8) return { isCorrect: true, marksAwarded: qMarks };
    if (ratio >= 0.4) {
      return {
        isCorrect: ratio >= 0.5,
        marksAwarded: Math.round(qMarks * ratio * 100) / 100,
      };
    }
    return { isCorrect: false, marksAwarded: 0 };
  }

  // Reference sentence / paragraph mode (concept coverage + bigram overlap + negation & spam guards)
  const refNegs = countNegations(cleanCorr);
  const candNegs = countNegations(cleanCand);
  const polarityMismatch = (refNegs % 2) !== (candNegs % 2);

  if (expandedCand.includes(cleanCorr) && !polarityMismatch) {
    return { isCorrect: true, marksAwarded: qMarks };
  }

  const refTokens = tokenizeContent(cleanCorr);
  if (refTokens.length === 0) return { isCorrect: false, marksAwarded: 0 };

  const uniqueRef = Array.from(new Set(refTokens));
  const overlap = uniqueRef.filter((t) => candSet.has(t)).length;
  const unigramCoverage = overlap / uniqueRef.length;

  let bigramBonus = 0;
  if (refTokens.length >= 2 && candTokens.length >= 2) {
    const candBigrams = new Set<string>();
    for (let i = 0; i < candTokens.length - 1; i++) {
      candBigrams.add(`${candTokens[i]}_${candTokens[i + 1]}`);
    }
    let bigramMatches = 0;
    const totalBigrams = refTokens.length - 1;
    for (let i = 0; i < totalBigrams; i++) {
      if (candBigrams.has(`${refTokens[i]}_${refTokens[i + 1]}`)) bigramMatches++;
    }
    bigramBonus = (bigramMatches / totalBigrams) * 0.15;
  }

  let score = Math.min(1, unigramCoverage + bigramBonus);

  // Spam / excessive repetition guard
  if (candTokens.length >= 6) {
    const diversity = candSet.size / candTokens.length;
    if (diversity < 0.35) {
      score *= diversity;
    }
  }

  // Minimum length guard for multi-concept reference sentences
  if (refTokens.length >= 4 && candTokens.length < Math.min(3, Math.ceil(refTokens.length * 0.4))) {
    score = Math.min(score, 0.3);
  }

  // Negation polarity flip penalty
  if (polarityMismatch) {
    score *= 0.4;
  }

  if (score >= 0.65) return { isCorrect: true, marksAwarded: qMarks };
  if (score >= 0.35) {
    return {
      isCorrect: score >= 0.5,
      marksAwarded: Math.round(qMarks * score * 100) / 100,
    };
  }
  return { isCorrect: false, marksAwarded: 0 };
}

// Check answer correctness supporting single-choice, multiple-choice, text/keyword, and array values
function checkAnswerCorrectness(q: any, candidateAns: any): boolean {
  if (candidateAns === null || candidateAns === undefined) return false;

  const correct = q.correctAnswer;
  if (correct === null || correct === undefined) return false;

  if (String(q.type || '').toUpperCase() === 'LONG_TEXT') {
    const cleanCand = cleanAnswerValue(candidateAns);
    const cleanCorr = cleanAnswerValue(correct);
    if (!cleanCand || !cleanCorr) return false;
    if (cleanCorr.includes(',')) {
      const keywords = cleanCorr.split(',').map((k) => k.trim()).filter(Boolean);
      return keywords.length > 0 && keywords.every((kw) => cleanCand.includes(kw));
    }
    return cleanCand.includes(cleanCorr);
  }

  // Multiple choice (array of correct answers)
  if (Array.isArray(correct)) {
    const candidateList = Array.isArray(candidateAns) ? candidateAns : [candidateAns];
    if (candidateList.length !== correct.length) return false;

    // Every correct answer must match a candidate selection
    const allCorrectMatched = correct.every(corrItem =>
      candidateList.some(candItem => isSingleAnswerMatch(q, candItem, corrItem))
    );
    // Every candidate selection must match a correct answer
    const allCandidateValid = candidateList.every(candItem =>
      correct.some(corrItem => isSingleAnswerMatch(q, candItem, corrItem))
    );

    return allCorrectMatched && allCandidateValid;
  }

  // Single choice, but candidate passed an array of 1
  if (Array.isArray(candidateAns)) {
    if (candidateAns.length !== 1) return false;
    return isSingleAnswerMatch(q, candidateAns[0], correct);
  }

  return isSingleAnswerMatch(q, candidateAns, correct);
}

export const evaluateAttempt = async (attemptId: string, candidateId: string) => {
    const attempt = await prisma.attempt.findFirst({ where: { id: attemptId, candidateId } });
    if (!attempt) return null;
    const [questions, answers, violations] = await Promise.all([
      prisma.question.findMany({ where: { examId: attempt.examId } }),
      prisma.answer.findMany({ where: { attemptId } }),
      prisma.violationEvent.findMany({ where: { attemptId } }),
    ]);

    let correct = 0;
    let wrong = 0;
    let obtainedMarks = 0;
    let totalMarks = 0;

    for (const q of questions) {
      const qMarks = Number(q.marks) || 1;
      const qNegative = Number(q.negativeMarks) || 0;
      totalMarks += qMarks;

      const ans = answers.find(a => a.questionId === q.id);
      const hasAnswer = ans && ans.selectedAnswer !== undefined && ans.selectedAnswer !== null && ans.selectedAnswer !== '';

      if (hasAnswer) {
        const qType = String(q.type || '').toUpperCase();
        let evalRes: { isCorrect: boolean; marksAwarded: number };

        if (qType === 'LONG_TEXT') {
          evalRes = evaluateLongTextAnswer(ans.selectedAnswer, q.correctAnswer, qMarks);
        } else if (qType === 'CODING') {
          const payload =
            typeof ans.selectedAnswer === 'object' && ans.selectedAnswer !== null
              ? (ans.selectedAnswer as any)
              : { code: String(ans.selectedAnswer || ''), language: q.topic || 'javascript' };
          const code = String(payload.code || '');
          const language = String(payload.language || q.topic || 'javascript');
          const codingCfg = (q.correctAnswer as any) || {};
          const testCases: CodingTestCase[] = Array.isArray(codingCfg.testCases)
            ? codingCfg.testCases
            : [];
          const runOptions = {
            functionName: codingCfg.functionName,
            requiredLogic: codingCfg.requiredLogic,
          };
          if (testCases.length === 0) {
            evalRes = { isCorrect: Boolean(code.trim()), marksAwarded: code.trim() ? qMarks : 0 };
          } else {
            const summary = await runCodingTestCases(language, code, testCases, runOptions);
            const logicOk = summary.logicCheck ? summary.logicCheck.ok : true;
            const rawAward = qMarks * (summary.passed / summary.total);
            evalRes = {
              isCorrect: summary.passed === summary.total && logicOk,
              marksAwarded: Math.round((logicOk ? rawAward : rawAward * 0.5) * 100) / 100,
            };
          }
        } else {
          const ok = checkAnswerCorrectness(q, ans.selectedAnswer);
          evalRes = { isCorrect: ok, marksAwarded: ok ? qMarks : -qNegative };
        }

        if (evalRes.isCorrect) {
          correct++;
        } else {
          wrong++;
        }
        obtainedMarks += evalRes.marksAwarded;

        await prisma.answer.update({
          where: { id: ans.id },
          data: { isCorrect: evalRes.isCorrect, marksAwarded: evalRes.marksAwarded }
        });
      }
    }

    const attempted = answers.filter(a => a.selectedAnswer !== undefined && a.selectedAnswer !== null && a.selectedAnswer !== '').length;
    const unanswered = Math.max(0, questions.length - attempted);
    obtainedMarks = Math.max(0, obtainedMarks);
    const percentage = totalMarks > 0 ? (obtainedMarks / totalMarks) * 100 : 0;
    const roundedPercentage = Math.round(percentage * 100) / 100;
    const pass = percentage >= 50;

    let timeTaken = 0;
    if (attempt.submittedAt && attempt.startedAt) {
      timeTaken = Math.max(0, Math.floor((attempt.submittedAt.getTime() - attempt.startedAt.getTime()) / 1000));
    } else if (attempt.startedAt) {
      timeTaken = Math.max(0, Math.floor((Date.now() - attempt.startedAt.getTime()) / 1000));
    }

    const riskScore = violations.reduce((acc, v) => acc + (v.severity === 'CRITICAL' ? 50 : v.severity === 'HIGH' ? 25 : 10), 0);

    const existingResult = await prisma.result.findFirst({ where: { attemptId } });
    const resultPayload = {
      totalQuestions: questions.length,
      attempted,
      correct,
      wrong,
      unanswered,
      totalMarks,
      obtainedMarks,
      percentage: roundedPercentage,
      pass,
      timeTaken,
      riskScore: Math.min(riskScore, 100),
      violations: violations.length
    };
    let result = existingResult
      ? await prisma.result.update({ where: { id: existingResult.id }, data: resultPayload })
      : await prisma.result.create({
          data: { attemptId, candidateId, examId: attempt.examId, ...resultPayload }
        });

    await prisma.attempt.update({
      where: { id: attempt.id },
      data: { score: obtainedMarks, percentage: roundedPercentage, resultStatus: pass ? 'PASS' : 'FAIL' }
    });

    try {
      const [candidate, exam] = await Promise.all([
        prisma.user.findUnique({ where: { id: candidateId } }),
        prisma.exam.findUnique({ where: { id: attempt.examId } }),
      ]);
      const driveUpload = await googleDriveService.uploadExamSubmission(
        { id: candidateId, name: candidate?.name || 'Candidate', email: candidate?.email },
        { id: attempt.examId, title: exam?.title || 'Exam', duration: exam?.duration, totalMarks },
        withMongoId(questions),
        withMongoId(answers),
        withMongoId(result),
        withMongoId(violations)
      );

      const driveFolderUrl = `https://drive.google.com/drive/folders/1P_3yKzFloiMrF8Pe1XFl9Lh-nqvPTit1?usp=sharing`;
      result = await prisma.result.update({
        where: { id: result.id },
        data: {
          driveReportUrl: driveUpload.htmlResult.webViewLink,
          driveJsonUrl: driveUpload.jsonResult.webViewLink,
          driveFolderUrl
        }
      });

      await prisma.attempt.update({
        where: { id: attempt.id },
        data: { driveReportUrl: driveUpload.htmlResult.webViewLink, driveFolderUrl }
      });
    } catch (driveErr) {
      console.warn('[GoogleDrive] Syncing exam answers report error:', driveErr);
    }

    return withMongoId(result);
};

export const recordViolation = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const attemptId = String(req.params.attemptId);
    const { type, severity, source, description, screenshot } = req.body;
    const candidateId = req.user?.userId || (req.user as any)?.id || req.body?.candidateId;

    let attempt = candidateId ? await prisma.attempt.findFirst({ where: { id: attemptId, candidateId } }) : null;
    if (!attempt) {
      attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
    }
    if (!attempt) {
      return res.status(404).json({ success: false, message: 'Attempt not found' });
    }
    const finalCandidateId = String(candidateId || attempt.candidateId);

    if (
      isAttemptMarkedSubmitted(attemptId, finalCandidateId) ||
      ['SUBMITTED', 'AUTO_SUBMITTED', 'FORCE_SUBMITTED', 'COMPLETED', 'TERMINATED', 'INVALIDATED'].includes(attempt.status) || 
      attempt.submittedAt
    ) {
      return res.status(200).json({ success: false, message: 'Exam attempt finalized. Violation detection is closed.' });
    }

    const shot = screenshot || req.body.image || req.body.snapshotImage || '';
    const driveFolderUrl = `https://drive.google.com/drive/folders/1P_3yKzFloiMrF8Pe1XFl9Lh-nqvPTit1?usp=sharing`;

    const recentDuplicate = await prisma.violationEvent.findFirst({
      where: {
        attemptId,
        type: type || 'VIOLATION',
        detectedAt: { gte: new Date(Date.now() - 3000) }
      }
    });
    if (recentDuplicate) {
      return res.status(200).json({ success: true, violation: withMongoId(recentDuplicate), deduplicated: true });
    }

    const violation = await prisma.violationEvent.create({
      data: {
        attemptId,
        candidateId: finalCandidateId,
        type: type || 'VIOLATION',
        severity: severity || 'CRITICAL',
        source: source || 'BROWSER',
        detectedAt: new Date(),
        actionTaken: req.body.actionTaken || 'LOG',
        description: description || '',
        screenshot: shot,
        snapshotImage: shot,
        hasScreenshot: Boolean(shot),
        driveFolderUrl
      }
    });

    emailService.dispatch(
      Promise.all([
        prisma.user.findUnique({ where: { id: finalCandidateId }, select: { name: true, email: true } }),
        prisma.attempt.findUnique({ where: { id: attemptId }, select: { examId: true } }),
      ]).then(async ([cand, att]) => {
        if (!cand?.email) return;
        const ex = att?.examId ? await prisma.exam.findUnique({ where: { id: att.examId }, select: { title: true } }) : null;
        return emailService.sendViolationAlertEmail(
          { name: cand.name, email: cand.email },
          ex?.title || 'Exam',
          {
            type: violation.type,
            severity: violation.severity,
            description: violation.description || undefined,
          }
        );
      })
    );

    try {
      const io = getIO();
      if (io) {
        const populatedViolation = await prisma.violationEvent.findUnique({
          where: { id: violation.id },
          include: {
            candidate: { select: { id: true, name: true, email: true } },
            attempt: { include: { exam: { select: { id: true, title: true } } } }
          }
        });

        io.to('proctors').emit('violation:alert', {
          candidateId,
          violation: populatedViolation ? withMongoId(populatedViolation) : withMongoId(violation)
        });

        if (shot) {
          io.to('proctors').emit('evidence:snapshot_alert', {
            candidateId,
            attemptId,
            type: type || 'VIOLATION',
            severity: severity || 'CRITICAL',
            description,
            image: shot,
            screenshot: shot
          });
        }
      }
    } catch (socketBroadcastErr) {
      console.warn('[AttemptController] Real-time socket broadcast warning:', socketBroadcastErr);
    }

    if (shot) {
      (async () => {
        try {
          const [candidate, exam] = await Promise.all([
            prisma.user.findUnique({ where: { id: finalCandidateId } }),
            prisma.exam.findUnique({ where: { id: attempt.examId } }),
          ]);
          const uploadRes = await googleDriveService.uploadViolationImage(
            shot,
            candidate?.name || 'Candidate',
            exam?.title || 'Exam',
            type || 'VIOLATION',
            new Date()
          );
          if (uploadRes?.webViewLink) {
            const updated = await prisma.violationEvent.update({
              where: { id: violation.id },
              data: { driveUrl: uploadRes.webViewLink },
              include: {
                candidate: { select: { id: true, name: true, email: true } },
                attempt: { include: { exam: { select: { id: true, title: true } } } }
              }
            });

            try {
              const io = getIO();
              if (io) {
                io.to('proctors').emit('violation:updated', {
                  violationId: violation.id,
                  driveUrl: uploadRes.webViewLink,
                  violation: withMongoId(updated)
                });
              }
            } catch (sockErr) {}
          }
        } catch (uploadErr) {
          console.warn('[GoogleDrive] Violation screenshot sync warning:', uploadErr);
        }
      })();
    }

    res.status(200).json({ success: true, violation: withMongoId(violation), driveFolderUrl });
  } catch (err) {
    next(err);
  }
};

export const recordCandidateProof = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const attemptId = String(req.params.attemptId);
    const { image, proofType } = req.body;
    const candidateId = req.user?.userId;
    if (!candidateId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const attempt = await prisma.attempt.findFirst({ where: { id: attemptId, candidateId } });
    if (!attempt) {
      return res.status(404).json({ success: false, message: 'Attempt not found' });
    }

    const [candidate, exam] = await Promise.all([
      prisma.user.findUnique({ where: { id: candidateId } }),
      prisma.exam.findUnique({ where: { id: attempt.examId } }),
    ]);
    const driveFolderUrl = `https://drive.google.com/drive/folders/1P_3yKzFloiMrF8Pe1XFl9Lh-nqvPTit1?usp=sharing`;

    let driveLink = driveFolderUrl;
    if (image) {
      try {
        const uploadRes = await googleDriveService.uploadCandidateProof(
          image,
          { id: candidateId, name: candidate?.name || 'Candidate', email: candidate?.email },
          exam?.title || 'Exam',
          proofType || 'Identity_Verification'
        );
        if (uploadRes?.webViewLink) {
          driveLink = uploadRes.webViewLink;
        }
      } catch (err) {
        console.warn('[GoogleDrive] Candidate proof upload warning:', err);
      }
    }

    await prisma.attempt.update({
      where: { id: attempt.id },
      data: { candidateProofUrl: driveLink, driveFolderUrl }
    });

    res.status(200).json({
      success: true,
      message: 'Candidate proof linked to Google Drive successfully',
      candidateProofUrl: driveLink,
      driveFolderUrl
    });
  } catch (err) {
    next(err);
  }
};

export const startAttemptTimer = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const attemptId = String(req.params.attemptId);
    const candidateId = req.user?.userId;
    if (!candidateId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const attempt = await prisma.attempt.findFirst({ where: { id: attemptId, candidateId } });
    if (!attempt) {
      return res.status(404).json({ success: false, message: 'Attempt not found' });
    }

    if (attempt.status !== AttemptStatus.IN_PROGRESS) {
      return res.status(400).json({ success: false, message: 'Attempt is not in progress' });
    }

    const exam = await prisma.exam.findUnique({ where: { id: attempt.examId } });
    const durationMinutes = exam?.duration || 60;
    const now = new Date();

    const existingStarted = attempt.startedAt ? new Date(attempt.startedAt).getTime() : 0;
    const isRecentlyStarted = !existingStarted || (now.getTime() - existingStarted < 10 * 60 * 1000);

    let finalAttempt = attempt;
    if (isRecentlyStarted) {
      finalAttempt = await prisma.attempt.update({
        where: { id: attempt.id },
        data: {
          startedAt: now,
          expiresAt: new Date(now.getTime() + durationMinutes * 60 * 1000),
          durationSeconds: durationMinutes * 60
        }
      });
    }

    res.status(200).json({
      success: true,
      startedAt: finalAttempt.startedAt,
      expiresAt: finalAttempt.expiresAt,
      durationSeconds: finalAttempt.durationSeconds || durationMinutes * 60
    });
  } catch (err) {
    next(err);
  }
};

export const runCodeForAttempt = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const attemptId = String(req.params.attemptId);
    const candidateId = req.user?.userId;
    if (!candidateId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { questionId, language, code } = req.body;
    if (!questionId) return res.status(400).json({ success: false, message: 'questionId is required' });

    const attempt = await prisma.attempt.findFirst({ where: { id: attemptId, candidateId } });
    if (!attempt) return res.status(404).json({ success: false, message: 'Attempt not found' });
    if (attempt.submittedAt) {
      return res.status(400).json({ success: false, message: 'Attempt already submitted' });
    }

    const q = await prisma.question.findFirst({
      where: { id: String(questionId), examId: attempt.examId },
    });
    if (!q || String(q.type || '').toUpperCase() !== 'CODING') {
      return res.status(404).json({ success: false, message: 'Coding question not found' });
    }

    const codingCfg = (q.correctAnswer as any) || {};
    const testCases: CodingTestCase[] = Array.isArray(codingCfg.testCases)
      ? codingCfg.testCases
      : [];

    const summary = await runCodingTestCases(
      String(language || q.topic || 'javascript'),
      String(code || ''),
      testCases,
      {
        functionName: codingCfg.functionName,
        requiredLogic: codingCfg.requiredLogic,
      }
    );

    res.status(200).json({
      success: true,
      passed: summary.passed,
      total: summary.total,
      results: summary.results,
      logicCheck: summary.logicCheck,
    });
  } catch (err) {
    next(err);
  }
};

