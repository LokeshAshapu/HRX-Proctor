import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

/**
 * Attaches `_id` as an alias of `id` recursively on plain objects/arrays
 * so existing frontend consumers expecting Mongo-style `_id` continue working.
 */
export function withMongoId<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => withMongoId(item)) as unknown as T;
  }
  const obj = value as Record<string, any>;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = withMongoId(v);
  }
  if (typeof out.id === 'string' && out._id === undefined) {
    out._id = out.id;
  }
  return out as T;
}

export default prisma;
