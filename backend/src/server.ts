import dotenv from 'dotenv';
dotenv.config();

import app from './app';
import http from 'http';
import { Server } from 'socket.io';
import prisma from './lib/prisma';

const port = process.env.PORT || 5000;
const server = http.createServer(app);

import { setupSockets } from './sockets/proctorSocket';
import { emailService } from './services/emailService';

const socketAllowedOrigins = [
  'https://flair.flyhii.in',
  'https://flair.flyhiibackend.in',
  'https://flair-oqvv.vercel.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  ...(process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map(s => s.trim()) : [])
];

const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const clean = origin.trim().replace(/\/+$/, '');
      if (socketAllowedOrigins.includes(clean) || clean.endsWith('.vercel.app') || process.env.NODE_ENV !== 'production') {
        return callback(null, true);
      }
      return callback(null, true);
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true
  }
});

setupSockets(io);

// Database connection (PostgreSQL via Prisma)
async function connectToDatabase() {
  try {
    await prisma.$connect();
    console.log('Connected to PostgreSQL');
  } catch (err: any) {
    console.error('Failed to connect to PostgreSQL:', err?.message || err);
    console.warn(`[Database] PostgreSQL is offline or DATABASE_URL is unconfigured in backend/.env.`);
    console.warn(`[Database] Server continues running on port ${port} for health checks and sockets.`);
    if (process.env.NODE_ENV === 'production') {
      process.exit(1);
    }
  }
}

connectToDatabase();
emailService.startDelayedAnswerKeyScheduler();

server.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
