import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { Role } from '../models/User';
import { AttemptStatus } from '../models/Attempt';
import { googleDriveService } from '../services/googleDriveService';
import { getJwtSecret } from '../config/jwt';
import prisma, { withMongoId } from '../lib/prisma';

async function getPopulatedViolation(id: string) {
  const v = await prisma.violationEvent.findUnique({
    where: { id },
    include: {
      candidate: { select: { id: true, name: true, email: true } },
      attempt: { include: { exam: { select: { id: true, title: true } } } }
    }
  });
  return v ? withMongoId(v) : null;
}

interface AuthenticatedSocket extends Socket {
  user?: {
    userId: string;
    role: Role;
  };
}

let ioInstance: Server | null = null;
export const getIO = (): Server | null => ioInstance;

// Track attempts and candidates that have clicked confirm & submit, to prevent false violations
const submittedAttempts = new Set<string>();
const submittedCandidates = new Set<string>();

export const markAttemptAsSubmitted = (attemptId: string, candidateId?: string) => {
  if (attemptId) {
    submittedAttempts.add(String(attemptId));
  }
  if (candidateId) {
    submittedCandidates.add(String(candidateId));
  }
};

export const isAttemptMarkedSubmitted = (attemptId: string, candidateId?: string): boolean => {
  if (attemptId && submittedAttempts.has(String(attemptId))) return true;
  if (candidateId && submittedCandidates.has(String(candidateId))) return true;
  return false;
};

export const setupSockets = (io: Server) => {
  ioInstance = io;
  // Authentication middleware for sockets
  io.use(async (socket: AuthenticatedSocket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.headers['authorization'];
    if (!token || token === 'null' || token === 'undefined' || !String(token).trim()) {
      return next(new Error('Authentication error: Token missing'));
    }

    const actualToken = String(token).replace(/^Bearer\s+/i, '').trim();
    const secret = getJwtSecret();
    
    jwt.verify(actualToken, secret, async (err: any, decoded: any) => {
      if (err) return next(new Error('Authentication error: Invalid or expired token'));
      
      // SEC-16: Session Revocation Check
      try {
        const activeSession = await prisma.session.findUnique({ where: { tokenIdentifier: actualToken } });
        if (activeSession && activeSession.isValid === false) {
          return next(new Error('Authentication error: Session revoked'));
        }
        socket.user = {
          ...decoded,
          userId: (decoded.userId || decoded.id || decoded._id)?.toString(),
          id: (decoded.id || decoded.userId || decoded._id)?.toString()
        };
        next();
      } catch (dbErr) {
        return next(new Error('Authentication error: DB failure'));
      }
    });
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    const userRole = socket.user?.role;
    const userId = socket.user?.userId;

    console.log(`[Socket] ${userRole} connected: ${userId}`);

    // Join room based on role
    if (userRole === Role.PROCTOR || userRole === Role.ADMIN) {
      socket.join('proctors');
    } else if (userRole === Role.CANDIDATE) {
      socket.join(`candidate_${userId}`);
    }

    // Candidate submitting or submitted event
    socket.on('attempt:submitting', (data: { attemptId?: string }) => {
      if (data?.attemptId) {
        submittedAttempts.add(String(data.attemptId));
      }
      if (userId) {
        submittedCandidates.add(String(userId));
      }
    });

    socket.on('attempt:submitted', (data: { attemptId?: string }) => {
      if (data?.attemptId) {
        submittedAttempts.add(String(data.attemptId));
      }
      if (userId) {
        submittedCandidates.add(String(userId));
      }
    });

    // Candidate emitting heartbeat
    socket.on('candidate:heartbeat', async (data) => {
      if (userRole !== Role.CANDIDATE) return;
      io.to('proctors').emit('candidate:status_update', {
        candidateId: userId,
        status: 'ONLINE',
        timestamp: new Date()
      });
    });

    // Camera/Screen status
    socket.on('camera:status', (status: 'STARTED' | 'STOPPED') => {
      if (userRole !== Role.CANDIDATE) return;
      io.to('proctors').emit('candidate:camera_status', { candidateId: userId, status });
    });

    socket.on('screen:status', (status: 'STARTED' | 'STOPPED') => {
      if (userRole !== Role.CANDIDATE) return;
      io.to('proctors').emit('candidate:screen_status', { candidateId: userId, status });
    });

    // Live Proctor-to-Candidate warning message
    socket.on('proctor:warn_candidate', (data: { candidateId?: string; message?: string }) => {
      if (userRole !== Role.PROCTOR && userRole !== Role.ADMIN) return;
      const targetId = String(data?.candidateId || '').trim();
      const msg = String(data?.message || '').trim();
      if (!targetId || !msg) return;
      io.to(`candidate_${targetId}`).emit('proctor:warning', {
        message: msg,
        from: 'Live Proctor',
        timestamp: new Date().toISOString(),
      });
    });

    // Receiving violation from candidate AI client
    socket.on('violation:created', async (data) => {
      if (userRole !== Role.CANDIDATE) return;
      if (
        (data?.attemptId && submittedAttempts.has(String(data.attemptId))) ||
        (userId && submittedCandidates.has(String(userId)))
      ) {
        return; // Violation rules are not applicable after candidate clicks confirm & submit
      }
      
      try {
        const attempt = await prisma.attempt.findUnique({ where: { id: data.attemptId } });
        if (!attempt || ['SUBMITTED', 'AUTO_SUBMITTED', 'FORCE_SUBMITTED', 'COMPLETED', 'TERMINATED', 'INVALIDATED'].includes(attempt.status) || attempt.submittedAt) {
          return;
        }

        const screenshot = data.screenshot || data.image || data.snapshotImage || '';
        const driveFolderUrl = `https://drive.google.com/drive/folders/1P_3yKzFloiMrF8Pe1XFl9Lh-nqvPTit1?usp=sharing`;

        // Check for deduplication within 3 seconds
        const recentDuplicate = await prisma.violationEvent.findFirst({
          where: {
            attemptId: data.attemptId,
            type: data.type || 'VIOLATION',
            detectedAt: { gte: new Date(Date.now() - 3000) }
          }
        });
        if (recentDuplicate) {
          return;
        }

        const effectiveCandidateId = String(userId || data.candidateId || attempt.candidateId);

        // 1. Immediately create and save violation in database
        const violation = await prisma.violationEvent.create({
          data: {
            attemptId: data.attemptId,
            candidateId: effectiveCandidateId,
            type: data.type || 'VIOLATION',
            severity: data.severity || 'CRITICAL',
            source: data.source || 'BROWSER',
            detectedAt: new Date(),
            actionTaken: data.actionTaken || 'LOG',
            description: data.description || '',
            screenshot,
            snapshotImage: screenshot,
            hasScreenshot: Boolean(screenshot),
            driveFolderUrl
          }
        });

        // 2. Immediately populate and broadcast to all proctors & admins
        const populatedViolation = await getPopulatedViolation(violation.id);

        io.to('proctors').emit('violation:alert', {
          candidateId: userId,
          violation: populatedViolation || withMongoId(violation)
        });

        // Also emit snapshot alert for instant proof lightbox
        if (screenshot) {
          io.to('proctors').emit('evidence:snapshot_alert', {
            candidateId: userId,
            attemptId: data.attemptId,
            type: data.type,
            severity: data.severity || 'CRITICAL',
            description: data.description,
            image: screenshot,
            screenshot
          });
        }

        // 3. Sync to Google Drive asynchronously in background (never blocks socket delivery)
        if (screenshot) {
          (async () => {
            try {
              const [candidate, exam] = await Promise.all([
                userId ? prisma.user.findUnique({ where: { id: userId } }) : null,
                prisma.exam.findUnique({ where: { id: attempt.examId } }),
              ]);
              const uploadRes = await googleDriveService.uploadViolationImage(
                screenshot,
                candidate?.name || 'Candidate',
                exam?.title || 'Exam',
                data.type || 'VIOLATION',
                new Date()
              );
              if (uploadRes?.webViewLink) {
                await prisma.violationEvent.update({
                  where: { id: violation.id },
                  data: { driveUrl: uploadRes.webViewLink, driveFileId: uploadRes.fileId }
                });
                const updated = await getPopulatedViolation(violation.id);

                io.to('proctors').emit('violation:updated', {
                  violationId: violation.id,
                  driveUrl: uploadRes.webViewLink,
                  violation: updated
                });
              }
            } catch (uploadErr) {
              console.warn('[GoogleDrive] Async screenshot sync warning:', uploadErr);
            }
          })();
        }
      } catch (err) {
        console.error('Socket violation save error', err);
      }
    });

    // Forward instant snapshots to proctors and link to latest violation if available
    socket.on('evidence:snapshot', async (data) => {
      if (userRole !== Role.CANDIDATE) return;
      if (
        (data?.attemptId && submittedAttempts.has(String(data.attemptId))) ||
        (userId && submittedCandidates.has(String(userId)))
      ) return;
      
      try {
        const attempt = await prisma.attempt.findUnique({ where: { id: data.attemptId } });
        if (!attempt || ['SUBMITTED', 'AUTO_SUBMITTED', 'FORCE_SUBMITTED', 'COMPLETED', 'TERMINATED', 'INVALIDATED'].includes(attempt.status) || attempt.submittedAt) return;

        const img = data.image || data.screenshot || data.snapshotImage || '';

        if (img) {
          const recentViolation = await prisma.violationEvent.findFirst({
            where: {
              attemptId: data.attemptId,
              candidateId: userId,
              type: data.type
            },
            orderBy: { detectedAt: 'desc' }
          });

          let savedViolationId: string | null = null;

          if (recentViolation) {
            const updatedRecent = await prisma.violationEvent.update({
              where: { id: recentViolation.id },
              data: {
                screenshot: img,
                snapshotImage: img,
                hasScreenshot: true,
                ...((data.description && !recentViolation.description) ? { description: data.description } : {})
              }
            });
            savedViolationId = updatedRecent.id;

            const populatedViolation = await getPopulatedViolation(updatedRecent.id);

            io.to('proctors').emit('violation:alert', {
              candidateId: userId,
              violation: populatedViolation || withMongoId(updatedRecent)
            });
          } else {
            const fallbackCandId = String(userId || data.candidateId || attempt.candidateId);
            const fallbackViolation = await prisma.violationEvent.create({
              data: {
                attemptId: data.attemptId,
                candidateId: fallbackCandId,
                type: data.type || 'VIOLATION',
                severity: data.severity || 'CRITICAL',
                source: data.source || 'AI',
                detectedAt: new Date(),
                actionTaken: 'LOG',
                description: data.description || 'Proctor surveillance snapshot captured.',
                screenshot: img,
                snapshotImage: img,
                hasScreenshot: true,
                driveFolderUrl: `https://drive.google.com/drive/folders/1P_3yKzFloiMrF8Pe1XFl9Lh-nqvPTit1?usp=sharing`
              }
            });
            savedViolationId = fallbackViolation.id;

            const populatedFallback = await getPopulatedViolation(fallbackViolation.id);

            io.to('proctors').emit('violation:alert', {
              candidateId: userId,
              violation: populatedFallback || withMongoId(fallbackViolation)
            });
          }

          // Background Google Drive sync
          (async () => {
            try {
              const [candidate, exam] = await Promise.all([
                userId ? prisma.user.findUnique({ where: { id: userId } }) : null,
                prisma.exam.findUnique({ where: { id: attempt.examId } }),
              ]);
              const uploadRes = await googleDriveService.uploadViolationImage(
                img,
                candidate?.name || 'Candidate',
                exam?.title || 'Exam',
                data.type || 'EVIDENCE',
                new Date()
              );
              if (uploadRes?.webViewLink && savedViolationId) {
                await prisma.violationEvent.update({
                  where: { id: savedViolationId },
                  data: { driveUrl: uploadRes.webViewLink }
                });
                const updated = await getPopulatedViolation(savedViolationId);

                io.to('proctors').emit('violation:updated', {
                  violationId: savedViolationId,
                  driveUrl: uploadRes.webViewLink,
                  violation: updated
                });
              }
            } catch (e) {
              console.warn('[GoogleDrive] Evidence snapshot drive upload error:', e);
            }
          })();
        }

        io.to('proctors').emit('evidence:snapshot_alert', {
          candidateId: userId,
          image: img,
          screenshot: img,
          ...data
        });
      } catch (err) {
        console.error('Socket evidence snapshot error', err);
      }
    });

    // Proctor Actions
    socket.on('admin:command', async (data: { candidateId: string, action: string, message?: string }) => {
      if (userRole !== Role.ADMIN && userRole !== Role.PROCTOR) return;
      
      try {
        const attemptDoc = await prisma.attempt.findFirst({
          where: { candidateId: data.candidateId, status: { in: [AttemptStatus.IN_PROGRESS, AttemptStatus.PAUSED] } }
        });
        if (attemptDoc) {
          const updateData: any = {};
          if (data.action === 'PAUSE') {
            updateData.status = AttemptStatus.PAUSED;
          } else if (data.action === 'RESUME') {
            updateData.status = AttemptStatus.IN_PROGRESS;
          } else if (data.action === 'TERMINATE') {
            updateData.status = AttemptStatus.TERMINATED;
            updateData.submittedAt = new Date();
          }
          if (Object.keys(updateData).length > 0) {
            await prisma.attempt.update({ where: { id: attemptDoc.id }, data: updateData });
          }
        }
      } catch (err) {
        console.error('Failed to update DB on admin command', err);
      }

      io.to(`candidate_${data.candidateId}`).emit('admin:command_received', {
        action: data.action,
        message: data.message
      });
    });

    // WebRTC Signaling
    socket.on('webrtc:offer', (data: { candidateId: string, offer: any, adminId: string }) => {
      if (userRole !== Role.ADMIN && userRole !== Role.PROCTOR) return;
      io.to(`candidate_${data.candidateId}`).emit('webrtc:offer', { offer: data.offer, adminId: data.adminId || socket.id });
    });

    socket.on('webrtc:answer', (data: { adminId: string, answer: any, candidateId: string }) => {
      if (userRole !== Role.CANDIDATE) return;
      // Force candidateId to be the actual userId
      io.to('proctors').emit('webrtc:answer', { answer: data.answer, candidateId: userId, adminId: data.adminId });
    });

    socket.on('webrtc:ice-candidate', (data: { target: 'CANDIDATE' | 'ADMIN', targetId: string, candidate: any, sourceId: string }) => {
      if (data.target === 'CANDIDATE') {
        io.to(`candidate_${data.targetId}`).emit('webrtc:ice-candidate', { candidate: data.candidate, sourceId: data.sourceId });
      } else {
        io.to('proctors').emit('webrtc:ice-candidate', { candidate: data.candidate, sourceId: data.sourceId });
      }
    });

    socket.on('disconnect', async () => {
      console.log(`[Socket] ${userRole} disconnected: ${userId}`);
      if (userRole === Role.CANDIDATE && userId) {
        io.to('proctors').emit('candidate:status_update', {
          candidateId: userId,
          status: 'OFFLINE',
          timestamp: new Date()
        });

        // Candidate has submitted the examination - no violations or screenshots applicable
        if (submittedCandidates.has(String(userId))) {
          return;
        }

        // Automatically detect exam window closure / abandonment during an active attempt
        try {
          const activeAttempt = await prisma.attempt.findFirst({
            where: { candidateId: userId, status: AttemptStatus.IN_PROGRESS }
          });

          if (activeAttempt) {
            if (
              activeAttempt.submittedAt || 
              submittedAttempts.has(String(activeAttempt.id)) ||
              submittedCandidates.has(String(userId)) ||
              submittedCandidates.has(String(activeAttempt.candidateId))
            ) {
              return;
            }
            const fresh = await prisma.attempt.findUnique({ where: { id: activeAttempt.id } });
            if (
              !fresh || 
              fresh.submittedAt || 
              ['SUBMITTED', 'AUTO_SUBMITTED', 'FORCE_SUBMITTED', 'COMPLETED', 'TERMINATED', 'INVALIDATED'].includes(fresh.status) || 
              submittedAttempts.has(String(activeAttempt.id)) ||
              submittedCandidates.has(String(userId))
            ) {
              return;
            }
            const now = new Date();
            const isExpired = activeAttempt.expiresAt && now > activeAttempt.expiresAt;
            if (!isExpired) {
              const recentCloseViolation = await prisma.violationEvent.findFirst({
                where: {
                  attemptId: activeAttempt.id,
                  type: { in: ['WINDOW_CLOSED', 'EXAM_ABANDONED', 'NETWORK_DISCONNECT'] },
                  detectedAt: { gte: new Date(Date.now() - 6000) }
                }
              });

              if (!recentCloseViolation) {
                const driveFolderUrl = `https://drive.google.com/drive/folders/1P_3yKzFloiMrF8Pe1XFl9Lh-nqvPTit1?usp=sharing`;
                const violation = await prisma.violationEvent.create({
                  data: {
                    attemptId: activeAttempt.id,
                    candidateId: activeAttempt.candidateId || userId,
                    type: 'WINDOW_CLOSED',
                    severity: 'CRITICAL',
                    source: 'SYSTEM',
                    actionTaken: 'FLAG',
                    detectedAt: now,
                    description: 'Candidate abruptly closed the examination window or disconnected while the test was in progress.',
                    driveFolderUrl
                  }
                });

                const populatedViolation = await getPopulatedViolation(violation.id);

                io.to('proctors').emit('violation:alert', {
                  candidateId: userId,
                  violation: populatedViolation || withMongoId(violation)
                });
                console.log(`[ProctorSocket] Recorded WINDOW_CLOSED violation for candidate ${userId} on attempt ${activeAttempt.id}`);
              }
            }
          }
        } catch (discErr) {
          console.error('[ProctorSocket] Error recording disconnect violation:', discErr);
        }
      }
    });
  });
};
