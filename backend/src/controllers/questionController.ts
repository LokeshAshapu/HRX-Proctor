import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { QuestionParserService } from '../services/questionParserService';
import prisma, { withMongoId } from '../lib/prisma';

export const uploadQuestionsMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 } // 25 MB limit
}).single('file');

export const getQuestions = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const examId = String(req.params.examId);
    const questions = await prisma.question.findMany({
      where: { examId },
      orderBy: { createdAt: 'asc' }
    });
    res.status(200).json({ success: true, questions: withMongoId(questions) });
  } catch (err) {
    next(err);
  }
};

export const createQuestion = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const examId = String(req.params.examId);
    const q = req.body;
    const question = await prisma.question.create({
      data: {
        examId,
        type: q.type || 'SINGLE_CHOICE',
        text: q.text,
        imageUrl: q.imageUrl || null,
        options: Array.isArray(q.options) ? q.options : [],
        correctAnswer: q.correctAnswer ?? '',
        marks: Number(q.marks) || 1,
        negativeMarks: Number(q.negativeMarks) || 0,
        category: q.category || 'General',
        topic: q.topic || null,
        difficulty: q.difficulty || 'MEDIUM',
        explanation: q.explanation || null,
        status: q.status || 'ACTIVE'
      }
    });

    res.status(201).json({ success: true, message: 'Question created', question: withMongoId(question) });
  } catch (err) {
    next(err);
  }
};

export const bulkCreateQuestions = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const examId = String(req.params.examId);
    const { questions } = req.body;

    if (!Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({ success: false, message: 'Valid questions array is required' });
    }

    const docs = questions.map((q: any) => ({
      examId,
      text: q.text || 'Question',
      type: q.type || 'SINGLE_CHOICE',
      imageUrl: q.imageUrl || null,
      category: q.category || 'General',
      marks: Number(q.marks) || 1,
      negativeMarks: Number(q.negativeMarks) || 0,
      options: Array.isArray(q.options) ? q.options : [
        { id: 'A', text: 'Option A' },
        { id: 'B', text: 'Option B' },
        { id: 'C', text: 'Option C' },
        { id: 'D', text: 'Option D' }
      ],
      correctAnswer: q.correctAnswer || 'A',
      explanation: q.explanation || null
    }));

    const created = await prisma.$transaction(
      docs.map((data) => prisma.question.create({ data }))
    );
    res.status(201).json({ 
      success: true, 
      message: `Successfully imported ${created.length} questions`, 
      count: created.length, 
      questions: withMongoId(created) 
    });
  } catch (err) {
    next(err);
  }
};

export const parseQuestionsDocument = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { examId } = req.params;
    const defaultCategory = (req.body.category as string) || 'General';
    const textData = req.body.text || req.body.textContent || req.body.content;
    let questions = [];

    if (req.file) {
      questions = await QuestionParserService.parseBuffer(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype,
        defaultCategory
      );
    } else if (textData) {
      questions = QuestionParserService.parseText(textData, defaultCategory);
    } else {
      return res.status(400).json({ 
        success: false, 
        message: 'No file or document text was provided for question parsing' 
      });
    }

    if (!questions || questions.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Could not extract any standard multiple choice questions from the document. Please ensure questions are numbered (e.g. 1. or Q1) with options (A, B, C, D).'
      });
    }

    res.status(200).json({
      success: true,
      count: questions.length,
      questions
    });
  } catch (err: any) {
    res.status(400).json({
      success: false,
      message: err?.message || 'Failed to parse questions from document.'
    });
  }
};

export const updateQuestion = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    const data: any = { ...req.body };
    delete data._id;
    delete data.id;
    const question = await prisma.question.update({ where: { id }, data });
    res.status(200).json({ success: true, message: 'Question updated', question: withMongoId(question) });
  } catch (err) {
    next(err);
  }
};

export const deleteQuestion = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = String(req.params.id);
    await prisma.question.deleteMany({ where: { id } });
    res.status(200).json({ success: true, message: 'Question deleted' });
  } catch (err) {
    next(err);
  }
};
