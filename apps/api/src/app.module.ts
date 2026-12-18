import { Controller, Get, Module } from '@nestjs/common';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { BullModule } from '@nestjs/bullmq';
import { AuthModule } from './auth/auth.module';
import { OrgModule } from './org/org.module';
import { AvailabilityModule } from './availability/availability.module';
import { AppointmentsModule } from './appointments/appointments.module';
import { NotificationsModule } from './notifications/notifications.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { PaymentsModule } from './payments/payments.module';
import { PlatformModule } from './platform/platform.module';
import { EcosystemModule } from './ecosystem/ecosystem.module';

const redis = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
@Controller()
class HealthController { @Get('health') health() { return { ok: true }; } }

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    BullModule.forRoot({ connection: { host: redis.hostname, port: +(redis.port || 6379) } }),
    AuthModule, OrgModule, AvailabilityModule, AppointmentsModule, NotificationsModule, IntegrationsModule, PaymentsModule, PlatformModule, EcosystemModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
