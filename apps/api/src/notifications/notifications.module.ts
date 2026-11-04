import { Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { PrismaService } from '../common/prisma.service';
import { NotificationsService } from './notifications.service';
import { sendEmail, sendWhatsApp } from './providers';

const MAX_ATTEMPTS = 5;

@Processor('notifications')
export class NotificationProcessor extends WorkerHost {
  constructor(private db: PrismaService) { super(); }
  async process(job: Job<{ id: string }>) {
    const n = await this.db.notificationJob.findUnique({ where: { id: job.data.id } });
    if (!n || n.status !== 'PENDING') return;               // idempotente
    const p = n.payload as any;
    try {
      if (n.channel === 'EMAIL') await sendEmail(n.recipient, p.subject, p.text);
      else await sendWhatsApp(n.recipient, p.vars);
      await this.db.notificationJob.update({ where: { id: n.id }, data: { status: 'SENT', sentAt: new Date(), lastError: null } });
    } catch (e: any) {
      const attempts = n.attempts + 1;
      await this.db.notificationJob.update({ where: { id: n.id }, data: {
        attempts, lastError: String(e.message).slice(0, 200),
        status: attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING', runAt: new Date(Date.now() + 2 ** attempts * 60_000) } });
    } // el turno nunca se ve afectado por un fallo de envío
  }
}

/** Relé del outbox + tareas periódicas (recordatorios y vencimiento de pendientes). */
@Injectable()
export class Scheduler implements OnModuleInit, OnModuleDestroy {
  private timers: NodeJS.Timeout[] = [];
  constructor(private db: PrismaService, private svc: NotificationsService, @InjectQueue('notifications') private q: Queue) {}
  onModuleInit() {
    this.timers.push(setInterval(() => this.relay().catch(console.error), 5_000));
    this.timers.push(setInterval(() => this.reminders().catch(console.error), 60_000));
    this.timers.push(setInterval(() => this.expireHolds().catch(console.error), 60_000));
  }
  onModuleDestroy() { this.timers.forEach(clearInterval); }

  async relay() {
    const due = await this.db.notificationJob.findMany({ where: { status: 'PENDING', runAt: { lte: new Date() } }, take: 50, orderBy: { runAt: 'asc' } });
    for (const j of due) {
      // reclamo atómico con "lease" de 2 min: dos réplicas no encolan el mismo trabajo
      const c = await this.db.notificationJob.updateMany({ where: { id: j.id, status: 'PENDING', runAt: j.runAt }, data: { runAt: new Date(Date.now() + 120_000) } });
      if (c.count) await this.q.add('send', { id: j.id }, { jobId: `${j.id}-${j.attempts}`, removeOnComplete: true, removeOnFail: 1000 });
    }
  }
  async reminders() {
    const orgs = await this.db.organization.findMany({ where: { suspended: false } });
    for (const org of orgs) for (const h of org.reminderHours) {
      const hi = new Date(Date.now() + h * 3_600_000), lo = new Date(hi.getTime() - 3_600_000);
      const appts = await this.db.appointment.findMany({ where: { organizationId: org.id, status: 'CONFIRMED', startsAt: { gt: lo, lte: hi } }, include: { customer: true } });
      for (const a of appts) await this.db.$transaction((tx) => this.svc.enqueue(tx, org, a, a.customer, 'reminder', `${h}h`));
    }
  }
  async expireHolds() {
    const old = await this.db.appointment.findMany({ where: { status: 'PENDING', holdExpiresAt: { lt: new Date() } }, include: { customer: true, organization: true } });
    for (const a of old) await this.db.$transaction(async (tx) => {
      await tx.appointment.update({ where: { id: a.id }, data: { status: 'REJECTED', cancellationReason: 'Solicitud vencida sin respuesta' } });
      await tx.appointmentEvent.create({ data: { appointmentId: a.id, actor: 'system', fromStatus: 'PENDING', toStatus: 'REJECTED', detail: 'hold vencido' } });
      await this.svc.enqueue(tx, a.organization, a, a.customer, 'rejected');
    });
  }
}

@Module({ imports: [BullModule.registerQueue({ name: 'notifications' })], providers: [NotificationsService, NotificationProcessor, Scheduler], exports: [NotificationsService] })
export class NotificationsModule {}
