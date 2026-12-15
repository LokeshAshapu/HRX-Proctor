import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { RecordingStatus } from '../models/RecordingSession';
import { EvidenceType } from '../models/Evidence';
import { AuditAction } from '../models/AuditLog';
import { AttemptStatus } from '../models/Attempt';
import { storageService } from '../services/storageService';
import { googleDriveService } from '../services/googleDriveService';
import { AuthRequest } from '../middleware/authMiddleware';
import prisma from '../lib/prisma';

export const startRecording = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { attemptId, type, mimeType, codec } = req.body;
    const userId = req.user!.userId;

    const attempt = await prisma.attempt.findFirst({ where: { id: attemptId, candidateId: userId } });
    if (!attempt) return res.status(404).json({ success: false, message: 'Attempt not found or unauthorized' });

    if (![AttemptStatus.IN_PROGRESS, AttemptStatus.PAUSED].includes(attempt.status as any)) {
      return res.status(400).json({ success: false, message: 'Cannot start recording for inactive attempt' });
    }

    // Check if recording session already exists
    let session = await prisma.recordingSession.findFirst({ where: { attemptId, candidateId: userId, type } });
    if (session) {
      session = await prisma.recordingSession.update({
        where: { id: session.id },
        data: { status: RecordingStatus.ACTIVE }
      });
    } else {
      const storagePrefix = `recordings/${attempt.examId}/${userId}/${attemptId}/${type.toLowerCase()}`;
      session = await prisma.recordingSession.create({
        data: {
          attemptId,
          candidateId: userId,
          examId: attempt.examId,
          type,
          mimeType,
          codec,
          storagePrefix,
          status: RecordingStatus.ACTIVE,
          startedAt: new Date()
        }
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: userId,
        actorRole: req.user!.role,
        attemptId,
        recordingSessionId: session.id,
        action: AuditAction.RECORDING_STARTED,
        result: 'SUCCESS',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      }
    });

    res.status(200).json({ success: true, recordingSessionId: session.id, status: session.status });
  } catch (err) {
    next(err);
  }
};

export const uploadChunk = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const recordingSessionId = String(req.params.recordingSessionId);
    const seqNum = Number(req.body.sequenceNumber);
    const { startTime, endTime, duration } = req.body;
    const userId = req.user!.userId;

    if (!req.file) return res.status(400).json({ success: false, message: 'No chunk data provided' });

    const session = await prisma.recordingSession.findFirst({ where: { id: recordingSessionId, candidateId: userId } });
    if (!session) return res.status(404).json({ success: false, message: 'Recording session not found' });

    if (![RecordingStatus.ACTIVE, RecordingStatus.RECOVERING, RecordingStatus.INTERRUPTED].includes(session.status as any)) {
      return res.status(400).json({ success: false, message: 'Recording session is not active' });
    }

    // Idempotency: Check if chunk already exists
    const existingChunk = await prisma.recordingChunk.findFirst({ where: { recordingSessionId, sequenceNumber: seqNum } });
    if (existingChunk) {
      return res.status(200).json({ success: true, message: 'Chunk already uploaded (idempotent)', chunkId: existingChunk.id });
    }

    // Calculate checksum
    const hash = crypto.createHash('sha256');
    hash.update(req.file.buffer);
    const checksum = hash.digest('hex');

    const storageKey = `${session.storagePrefix}/${seqNum.toString().padStart(6, '0')}.webm`;
    
    // Upload to Storage
    await storageService.uploadChunk(storageKey, req.file.buffer, req.file.mimetype);

    const chunk = await prisma.recordingChunk.create({
      data: {
        recordingSessionId,
        attemptId: session.attemptId,
        sequenceNumber: seqNum,
        storageKey,
        byteSize: req.file.size,
        mimeType: req.file.mimetype,
        checksum,
        startedAt: new Date(Number(startTime)),
        endedAt: new Date(Number(endTime)),
        uploadStatus: 'COMPLETED',
        uploadedAt: new Date()
      }
    });

    // Update Session Metadata
    await prisma.recordingSession.update({
      where: { id: session.id },
      data: {
        totalBytes: session.totalBytes + req.file.size,
        totalChunks: session.totalChunks + 1,
        totalDurationSeconds: session.totalDurationSeconds + (Number(duration) / 1000),
        lastChunkAt: new Date()
      }
    });

    res.status(200).json({ success: true, chunkId: chunk.id });
  } catch (err) {
    if (req.params.recordingSessionId) {
      await prisma.auditLog.create({
        data: {
          actorId: req.user!.userId,
          actorRole: req.user!.role,
          recordingSessionId: String(req.params.recordingSessionId),
          action: AuditAction.RECORDING_FAILED,
          result: 'UPLOAD_FAILED',
          ipAddress: req.ip,
          userAgent: req.headers['user-agent']
        }
      }).catch(() => {});
    }
    next(err);
  }
};

export const completeRecording = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const recordingSessionId = String(req.params.recordingSessionId);
    const userId = req.user!.userId;

    const session = await prisma.recordingSession.findFirst({ where: { id: recordingSessionId, candidateId: userId } });
    if (!session) return res.status(404).json({ success: false, message: 'Recording session not found' });

    await prisma.recordingSession.update({
      where: { id: session.id },
      data: { status: RecordingStatus.COMPLETED, stoppedAt: new Date() }
    });

    // 1. Fetch chunks and merge
    const chunks = await prisma.recordingChunk.findMany({
      where: { recordingSessionId },
      orderBy: { sequenceNumber: 'asc' }
    });
    const baseStorageDir = process.env.VERCEL ? require('os').tmpdir() : path.join(__dirname, '../../temp_storage');
    const mergedFilePath = path.join(baseStorageDir, `merged_${recordingSessionId}.webm`);
    
    const writeStream = fs.createWriteStream(mergedFilePath);
    for (const chunk of chunks) {
      const chunkPath = storageService.getFilePath(chunk.storageKey);
      if (fs.existsSync(chunkPath)) {
        writeStream.write(fs.readFileSync(chunkPath));
      }
    }
    writeStream.end();

    // 2. Fetch User and Exam info for naming
    const [exam, candidate] = await Promise.all([
      prisma.exam.findUnique({ where: { id: session.examId } }),
      prisma.user.findUnique({ where: { id: userId } }),
    ]);
    
    // 3. Upload to Google Drive
    if (exam && candidate) {
      await new Promise(resolve => writeStream.on('finish', resolve));
      const driveLink = await googleDriveService.uploadVideo(mergedFilePath, candidate.name, exam.title, session.type);
      if (driveLink) {
        await prisma.recordingSession.update({
          where: { id: session.id },
          data: { storagePrefix: driveLink }
        });
      }
      // Cleanup merged file
      if (fs.existsSync(mergedFilePath)) {
        fs.unlinkSync(mergedFilePath);
      }
      // Cleanup raw chunk files
      for (const chunk of chunks) {
        const chunkPath = storageService.getFilePath(chunk.storageKey);
        if (fs.existsSync(chunkPath)) {
          fs.unlinkSync(chunkPath);
        }
      }
    }

    await prisma.auditLog.create({
      data: {
        actorId: userId,
        actorRole: req.user!.role,
        recordingSessionId: session.id,
        action: AuditAction.RECORDING_COMPLETED,
        result: 'SUCCESS',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      }
    });

    res.status(200).json({ success: true, message: 'Recording marked as completed and uploaded to Drive' });
  } catch (err) {
    next(err);
  }
};

// Admin endpoints for playback
export const getRecordingPlayback = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const recordingSessionId = String(req.params.recordingSessionId);
    
    // Support lookup by either recordingSessionId or attemptId
    const chunks = await prisma.recordingChunk.findMany({
      where: {
        OR: [{ recordingSessionId }, { attemptId: recordingSessionId }],
        uploadStatus: 'COMPLETED'
      },
      orderBy: { sequenceNumber: 'asc' }
    });
    
    if (chunks.length === 0) {
      return res.status(200).json({ success: true, chunks: [] });
    }

    // Generate signed URLs for all chunks
    const signedUrls = await Promise.all(chunks.map(async chunk => {
      const url = await storageService.generateSignedUrl(chunk.storageKey);
      return { 
        sequence: chunk.sequenceNumber, 
        chunkIndex: chunk.sequenceNumber,
        url, 
        fileUrl: url,
        createdAt: chunk.uploadedAt || chunk.createdAt || new Date(),
        duration: chunk.endedAt.getTime() - chunk.startedAt.getTime() 
      };
    }));

    const sessionExists = await prisma.recordingSession.findUnique({ where: { id: recordingSessionId }, select: { id: true } });
    const sessionFk = sessionExists ? recordingSessionId : null;

    await prisma.auditLog.create({
      data: {
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        recordingSessionId: sessionFk,
        action: AuditAction.PLAYBACK_REQUESTED,
        result: 'SUCCESS',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      }
    }).catch(() => {});
    
    await prisma.auditLog.create({
      data: {
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        recordingSessionId: sessionFk,
        action: AuditAction.SIGNED_URL_GENERATED,
        result: 'SUCCESS',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      }
    }).catch(() => {});

    res.status(200).json({ success: true, chunks: signedUrls });
  } catch (err) {
    next(err);
  }
};

export const uploadSnapshot = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { attemptId, violationId, severity, description } = req.body;
    const userId = req.user!.userId;

    if (!req.file) return res.status(400).json({ success: false, message: 'No image data provided' });
    
    // SEC-08: Verify ownership and attempt status
    const attempt = await prisma.attempt.findFirst({ where: { id: attemptId, candidateId: userId } });
    if (!attempt || attempt.status !== 'IN_PROGRESS') {
      return res.status(403).json({ success: false, message: 'Invalid or inactive attempt' });
    }

    const storageKey = `evidence/${attemptId}/${Date.now()}.jpg`;
    await storageService.uploadChunk(storageKey, req.file.buffer, req.file.mimetype);

    // Also sync to Google Drive folder: 1P_3yKzFloiMrF8Pe1XFl9Lh-nqvPTit1
    let driveLink = '';
    try {
      const [candidate, exam] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId } }),
        prisma.exam.findUnique({ where: { id: attempt.examId } }),
      ]);
      const uploadRes = await googleDriveService.uploadViolationImage(
        req.file.buffer,
        candidate?.name || 'Candidate',
        exam?.title || 'Exam',
        severity || 'SNAPSHOT',
        new Date()
      );
      if (uploadRes?.webViewLink) {
        driveLink = uploadRes.webViewLink;
      }
    } catch (e) {
      console.warn('[GoogleDrive] Evidence snapshot upload error:', e);
    }

    const evidence = await prisma.evidence.create({
      data: {
        attemptId,
        candidateId: userId,
        violationId: violationId || null,
        type: EvidenceType.CAMERA_SNAPSHOT,
        captureTime: new Date(),
        storageKey,
        mimeType: req.file.mimetype,
        byteSize: req.file.size,
        severity: severity || 'MEDIUM',
        description: description || 'Snapshot',
      }
    });

    await prisma.auditLog.create({
      data: {
        actorId: userId,
        actorRole: req.user!.role,
        attemptId,
        evidenceId: evidence.id,
        action: AuditAction.EVIDENCE_CREATED,
        result: 'SUCCESS',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      }
    });

    res.status(200).json({ success: true, evidenceId: evidence.id, driveLink });
  } catch (err) {
    next(err);
  }
};
