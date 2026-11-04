import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../common/prisma.service';

export const Roles = (...r: string[]) => SetMetadata('roles', r);

/** Aislamiento multiempresa: valida JWT y que el usuario sea miembro de :orgId con un rol permitido. */
@Injectable()
export class OrgGuard implements CanActivate {
  constructor(private jwt: JwtService, private db: PrismaService, private ref: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const raw = (req.headers.authorization ?? '').replace('Bearer ', '');
    let sub: string;
    try { sub = (await this.jwt.verifyAsync(raw)).sub; } catch { throw new UnauthorizedException(); }
    const m = await this.db.membership.findUnique({
      where: { userId_organizationId: { userId: sub, organizationId: req.params.orgId } }, include: { user: true, organization: true } });
    if (!m || !m.user.active || m.organization.suspended) throw new ForbiddenException();
    const roles = this.ref.get<string[]>('roles', ctx.getHandler());
    if (roles?.length && !roles.includes(m.role)) throw new ForbiddenException();
    req.user = { id: sub, role: m.role }; req.org = m.organization;
    return true;
  }
}
