import { Request, Response } from 'express';
import { TicketCategory, TicketPriority, TicketStatus } from '../models/SupportTicket';
import prisma, { withMongoId } from '../lib/prisma';
import { emailService } from '../services/emailService';

// POST /api/support - Public submission from Contact Support Desk
export const createSupportTicket = async (req: Request, res: Response) => {
  try {
    const { name, email, category, message } = req.body;

    if (!name || !email || !message) {
      return res.status(400).json({ 
        success: false, 
        message: 'Name, email, and issue description are required.' 
      });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanName = String(name).trim();
    const cleanMessage = String(message).trim();

    // 1. Name validation: letters and spaces only (no emojis or special characters)
    const nameRegex = /^[a-zA-Z\s]{2,60}$/;
    if (!nameRegex.test(cleanName)) {
      return res.status(400).json({ 
        success: false, 
        message: 'Full name must contain only alphabetical letters (A-Z, a-z) and spaces. Emojis and special characters are not allowed.' 
      });
    }

    // 2. Email validation: @gmail.com only
    if (!/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(cleanEmail)) {
      return res.status(400).json({ 
        success: false, 
        message: 'Only @gmail.com email addresses are accepted.' 
      });
    }

    // 3. Description validation: no emojis
    const emojiRegex = /\p{Extended_Pictographic}/u;
    if (emojiRegex.test(cleanMessage)) {
      return res.status(400).json({ 
        success: false, 
        message: 'Description cannot contain emojis. Please describe your issue using plain text only.' 
      });
    }

    // 4. Description length limit: 10 to 500 characters
    if (cleanMessage.length < 10 || cleanMessage.length > 500) {
      return res.status(400).json({ 
        success: false, 
        message: 'Description must be between 10 and 500 characters.' 
      });
    }

    // Default priority mapping based on issue severity
    let initialPriority: TicketPriority = 'MEDIUM';
    if (category === 'TECHNICAL' || category === 'EXAM_ACCESS') {
      initialPriority = 'HIGH';
    }

    const ticket = await prisma.supportTicket.create({
      data: {
        name: cleanName,
        email: cleanEmail,
        category: (category as TicketCategory) || 'TECHNICAL',
        message: cleanMessage,
        status: 'OPEN',
        priority: initialPriority,
        ipAddress: req.ip || (req.headers['x-forwarded-for'] as string) || '',
        userAgent: (req.headers['user-agent'] as string) || ''
      }
    });

    emailService.dispatch(
      emailService.sendSupportTicketCreatedEmail({
        id: ticket.id,
        name: ticket.name,
        email: ticket.email,
        category: ticket.category,
        message: ticket.message,
      })
    );

    return res.status(201).json({
      success: true,
      message: 'Your support inquiry has been recorded successfully. An administrator will review it shortly.',
      ticket: {
        id: ticket.id,
        name: ticket.name,
        email: ticket.email,
        category: ticket.category,
        status: ticket.status,
        createdAt: ticket.createdAt
      }
    });
  } catch (error: any) {
    console.error('Error creating support ticket:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to record support ticket. Please try again later.'
    });
  }
};

// GET /api/admin/support - Admin Help Desk tickets list with statistics
export const getSupportTickets = async (req: Request, res: Response) => {
  try {
    const { status, category, search } = req.query;

    const where: any = {};

    if (status && status !== 'ALL') {
      where.status = String(status);
    }

    if (category && category !== 'ALL') {
      where.category = String(category);
    }

    if (search && typeof search === 'string' && search.trim()) {
      const term = search.trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
        { message: { contains: term, mode: 'insensitive' } },
        { adminNotes: { contains: term, mode: 'insensitive' } }
      ];
    }

    const { statsOnly } = req.query;

    if (statsOnly === 'true') {
      const [totalCount, openCount, inProgressCount, resolvedCount, closedCount] = await Promise.all([
        prisma.supportTicket.count(),
        prisma.supportTicket.count({ where: { status: 'OPEN' } }),
        prisma.supportTicket.count({ where: { status: 'IN_PROGRESS' } }),
        prisma.supportTicket.count({ where: { status: 'RESOLVED' } }),
        prisma.supportTicket.count({ where: { status: 'CLOSED' } })
      ]);

      return res.json({
        success: true,
        stats: {
          total: totalCount,
          open: openCount,
          inProgress: inProgressCount,
          resolved: resolvedCount,
          closed: closedCount
        }
      });
    }

    const [rawTickets, totalCount, openCount, inProgressCount, resolvedCount, closedCount] = await Promise.all([
      prisma.supportTicket.findMany({
        where,
        include: { resolver: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.supportTicket.count(),
      prisma.supportTicket.count({ where: { status: 'OPEN' } }),
      prisma.supportTicket.count({ where: { status: 'IN_PROGRESS' } }),
      prisma.supportTicket.count({ where: { status: 'RESOLVED' } }),
      prisma.supportTicket.count({ where: { status: 'CLOSED' } })
    ]);

    const tickets = rawTickets.map((t) => withMongoId({ ...t, resolvedBy: t.resolver || t.resolvedBy }));

    return res.json({
      success: true,
      tickets,
      stats: {
        total: totalCount,
        open: openCount,
        inProgress: inProgressCount,
        resolved: resolvedCount,
        closed: closedCount
      }
    });
  } catch (error: any) {
    console.error('Error fetching support tickets:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve help desk tickets.'
    });
  }
};

// PATCH /api/admin/support/:id - Admin update status, notes, or priority
export const updateSupportTicket = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { status, priority, adminNotes } = req.body;

    const existing = await prisma.supportTicket.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Support ticket not found.'
      });
    }

    const data: any = {};
    if (status) {
      data.status = status as TicketStatus;
      if (status === 'RESOLVED' || status === 'CLOSED') {
        data.resolvedAt = new Date();
        if ((req as any).user?.id || (req as any).user?.userId) {
          data.resolvedBy = (req as any).user.id || (req as any).user.userId;
        }
      }
    }

    if (priority) {
      data.priority = priority as TicketPriority;
    }

    if (adminNotes !== undefined) {
      data.adminNotes = adminNotes;
    }

    const ticket = await prisma.supportTicket.update({ where: { id }, data });

    emailService.dispatch(
      emailService.sendSupportTicketUpdatedEmail({
        id: ticket.id,
        name: ticket.name,
        email: ticket.email,
        status: ticket.status,
        adminNotes: ticket.adminNotes,
      })
    );

    return res.json({
      success: true,
      message: 'Support ticket updated successfully.',
      ticket: withMongoId(ticket)
    });
  } catch (error: any) {
    console.error('Error updating support ticket:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update support ticket.'
    });
  }
};

// DELETE /api/admin/support/:id - Admin delete/archive ticket
export const deleteSupportTicket = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const deleted = await prisma.supportTicket.deleteMany({ where: { id } });

    if (deleted.count === 0) {
      return res.status(404).json({
        success: false,
        message: 'Support ticket not found.'
      });
    }

    return res.json({
      success: true,
      message: 'Support ticket removed successfully.'
    });
  } catch (error: any) {
    console.error('Error deleting support ticket:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete support ticket.'
    });
  }
};
