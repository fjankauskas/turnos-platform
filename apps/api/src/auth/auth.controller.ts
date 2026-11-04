import { Body, Controller, Post, UnauthorizedException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsString, MinLength } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma.service';
import { audit } from '../common/audit';
import { AccountService } from './account.controller';

class Creds { @IsEmail() email: string; @IsString() @MinLength(10) password: string; }
class Register extends Creds { @IsString() @MinLength(2) businessName: string; @IsString() slug: string; }

@Controller('auth')
export class AuthController {
  constructor(private db: PrismaService, private jwt: JwtService, private acc: AccountService) {}

  @Post('register') @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async register(@Body() b: Register) {
    if (!/^[a-z0-9-]{3,40}$/.test(b.slug)) throw new ConflictException('Slug inválido');
    if ((await this.db.user.findUnique({ where: { email: b.email.toLowerCase() } })) || (await this.db.organization.findUnique({ where: { slug: b.slug } })))
      throw new ConflictException('Correo o enlace ya en uso');
    const passwordHash = await bcrypt.hash(b.password, 12);
    const res = await this.db.$transaction(async (tx) => {
      const org = await tx.organization.create({ data: { name: b.businessName, slug: b.slug } });
      const user = await tx.user.create({ data: { email: b.email.toLowerCase(), passwordHash } });
      await tx.membership.create({ data: { userId: user.id, organizationId: org.id, role: 'OWNER' } });
      await tx.professional.create({ data: { organizationId: org.id, name: 'Agenda principal' } }); // agenda por defecto
      for (const weekday of [1, 2, 3, 4, 5, 6]) await tx.businessHour.create({ data: { organizationId: org.id, weekday, startMin: 540, endMin: 1140 } });
      return { org, user };
    });
    await audit(this.db, { organizationId: res.org.id, userId: res.user.id, action: 'org.register' });
    void this.acc.sendVerification(res.user);
    return { token: await this.sign(res.user.id), organizationId: res.org.id };
  }

  @Post('login') @Throttle({ default: { limit: 8, ttl: 60_000 } })
  async login(@Body() b: Creds) {
    const u = await this.db.user.findUnique({ where: { email: b.email.toLowerCase() } });
    if (!u || !u.active || (u.lockedUntil && u.lockedUntil > new Date())) throw new UnauthorizedException('Credenciales inválidas');
    if (!(await bcrypt.compare(b.password, u.passwordHash))) {
      const failed = u.failedLogins + 1;
      await this.db.user.update({ where: { id: u.id }, data: { failedLogins: failed, lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60_000) : null } });
      throw new UnauthorizedException('Credenciales inválidas');
    }
    await this.db.user.update({ where: { id: u.id }, data: { failedLogins: 0, lockedUntil: null } });
    const orgs = await this.db.membership.findMany({ where: { userId: u.id }, select: { organizationId: true, role: true } });
    return { token: await this.sign(u.id), organizations: orgs };
  }
  private sign(sub: string) { return this.jwt.signAsync({ sub }); }
}
