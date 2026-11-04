import { PrismaService } from './prisma.service';
export const audit = (db: PrismaService, a: { organizationId?: string; userId?: string; action: string; entity?: string; entityId?: string; meta?: any }) =>
  db.auditLog.create({ data: a }).catch(() => undefined);
