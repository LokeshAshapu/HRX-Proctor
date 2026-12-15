import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import { Role } from '../models/User';
import prisma from '../lib/prisma';

dotenv.config();

async function seedAdmin() {
  try {
    await prisma.$connect();
    console.log('Connected to PostgreSQL');

    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminEmail || !adminPassword) {
      console.error('Error: ADMIN_EMAIL and ADMIN_PASSWORD must be provided in the environment variables.');
      process.exit(1);
    }

    const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });

    if (existingAdmin) {
      console.log('Admin user already exists:', adminEmail);
      process.exit(0);
    }

    const hashedPassword = await bcrypt.hash(adminPassword, 12);

    await prisma.user.create({
      data: {
        name: 'System Administrator',
        email: adminEmail,
        passwordHash: hashedPassword,
        role: Role.ADMIN,
        status: 'APPROVED',
        emailVerifiedAt: new Date()
      }
    });
    console.log('Successfully created Admin user:');
    console.log('Email:', adminEmail);
    console.log('Password: [HIDDEN]');
    process.exit(0);
  } catch (err) {
    console.error('Seed admin error:', err);
    process.exit(1);
  }
}

seedAdmin();
