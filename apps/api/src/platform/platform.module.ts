import { Body, CanActivate, Controller, ExecutionContext, Get, Injectable, Module, Param, Patch, Req, UnauthorizedException, UseGuards, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { PrismaService } from '../common/prisma.service';
import { audit } from '../common/audit';

@Injectable()
export class PlatformGuard implements CanActivate {
  constructor(private jwt: JwtService, private db: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest(); let sub: string;
    try { sub = (await this.jwt.verifyAsync((req.headers.authorization ?? '').replace('Bearer ', ''))).sub; } catch { throw new UnauthorizedException(); }
    const u = await this.db.user.findUnique({ where: { id: sub } });
    if (!u?.active || !u.isPlatformAdmin) throw new ForbiddenException();
    req.user = { id: sub }; return true;
  }
}
class OrgPatch { @IsOptional() @IsBoolean() suspended?: boolean; @IsOptional() @IsEnum(['FREE', 'PRO', 'PREMIUM']) plan?: string }

/** El administrador de plataforma ve métricas y estado de cuentas, pero NO datos personales de los clientes de los negocios. */
@Controller('platform') @UseGuards(PlatformGuard)
export class PlatformController {
  constructor(private db: PrismaService) {}
  @Get('orgs') orgs() { return this.db.organization.findMany({ select: { id: true, name: true, slug: true, plan: true, suspended: true, createdAt: true, _count: { select: { appointments: true, professionals: true } } }, orderBy: { createdAt: 'desc' }, take: 500 }); }
  @Patch('orgs/:id') async patch(@Param('id') id: string, @Body() b: OrgPatch, @Req() r: any) { await audit(this.db, { organizationId: id, userId: r.user.id, action: 'platform.org_update', meta: b }); return this.db.organization.update({ where: { id }, data: b }); }
  @Get('stats') async stats() {
    const [orgs, appts, failed, byPlan] = await Promise.all([this.db.organization.count(), this.db.appointment.count(), this.db.notificationJob.count({ where: { status: 'FAILED' } }), this.db.organization.groupBy({ by: ['plan'], _count: true })]);
    return { orgs, appts, failedNotifications: failed, byPlan };
  }
  @Get('failures') failures() { return this.db.notificationJob.findMany({ where: { status: 'FAILED' }, select: { id: true, organizationId: true, channel: true, event: true, attempts: true, lastError: true }, take: 100 }); }
}
@Module({ controllers: [PlatformController], providers: [PlatformGuard] })
export class PlatformModule {}
