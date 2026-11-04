import { Body, Controller, ForbiddenException, Headers, Post, UnauthorizedException, BadRequestException, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsString, MinLength } from 'class-validator';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma.service';
import { sendEmail } from '../notifications/providers';
import { audit } from '../common/audit';

const sha = (t: string) => createHash('sha256').update(t).digest('hex');

@Injectable()
export class AccountService {
  constructor(private db: PrismaService) {}
  async issue(userId: string, kind: 'reset' | 'verify', ttlMin: number) {
    const raw = randomBytes(32).toString('hex');
    await this.db.authToken.create({ data: { userId, kind, tokenHash: sha(raw), expiresAt: new Date(Date.now() + ttlMin * 60_000) } });
    return raw;
  }
  async consume(raw: string, kind: string) {
    const t = await this.db.authToken.findUnique({ where: { tokenHash: sha(raw) } });
    if (!t || t.kind !== kind || t.usedAt || t.expiresAt < new Date()) throw new BadRequestException('Enlace inválido o vencido');
    await this.db.authToken.update({ where: { id: t.id }, data: { usedAt: new Date() } });
    return t.userId;
  }
  async sendVerification(u: { id: string; email: string }) {
    const t = await this.issue(u.id, 'verify', 24 * 60);
    await sendEmail(u.email, 'Verificá tu correo', `Confirmá tu correo: ${process.env.APP_URL}/admin?modo=verificar&token=${t}`).catch(() => undefined);
  }
}
class Email { @IsEmail() email: string }
class Tok { @IsString() token: string }
class Reset extends Tok { @IsString() @MinLength(10) password: string }
class GoogleDto { @IsString() code: string; @IsString() redirectUri: string }
class BusinessDto { @IsString() @MinLength(2) businessName: string; @IsString() slug: string }

@Controller('auth')
export class AccountController {
  constructor(private db: PrismaService, private acc: AccountService, private jwt: JwtService) {}

  @Post('forgot') @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async forgot(@Body() b: Email) {                      // responde siempre igual: no revela si el correo existe
    const u = await this.db.user.findUnique({ where: { email: b.email.toLowerCase() } });
    if (u?.active) { const t = await this.acc.issue(u.id, 'reset', 60); await sendEmail(u.email, 'Restablecer contraseña', `Elegí una nueva contraseña (vence en 1 hora): ${process.env.APP_URL}/admin?modo=reset&token=${t}`).catch(() => undefined); }
    return { ok: true };
  }
  @Post('reset') @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async reset(@Body() b: Reset) {
    const id = await this.acc.consume(b.token, 'reset');
    await this.db.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(b.password, 12), failedLogins: 0, lockedUntil: null } });
    await audit(this.db, { userId: id, action: 'auth.password_reset' });
    return { ok: true };
  }
  @Post('verify') async verify(@Body() b: Tok) { const id = await this.acc.consume(b.token, 'verify'); await this.db.user.update({ where: { id }, data: { emailVerified: true } }); return { ok: true }; }
  @Post('verify/resend') @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async resend(@Body() b: Email) { const u = await this.db.user.findUnique({ where: { email: b.email.toLowerCase() } }); if (u && !u.emailVerified) await this.acc.sendVerification(u); return { ok: true }; }

  /** Inicio de sesión con Google (OAuth, flujo de código). */
  @Post('google') @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async google(@Body() b: GoogleDto) {
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ code: b.code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: b.redirectUri, grant_type: 'authorization_code' }) });
    if (!r.ok) throw new UnauthorizedException();
    const info: any = await (await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + (await r.json() as any).id_token)).json();
    if (info.aud !== process.env.GOOGLE_CLIENT_ID || info.email_verified !== 'true') throw new UnauthorizedException();
    let u = await this.db.user.findFirst({ where: { OR: [{ googleId: info.sub }, { email: info.email.toLowerCase() }] } });
    if (u && !u.active) throw new UnauthorizedException();
    u = u ? await this.db.user.update({ where: { id: u.id }, data: { googleId: info.sub, emailVerified: true } })
          : await this.db.user.create({ data: { email: info.email.toLowerCase(), googleId: info.sub, emailVerified: true, passwordHash: await bcrypt.hash(randomBytes(24).toString('hex'), 12) } });
    const organizations = await this.db.membership.findMany({ where: { userId: u.id }, select: { organizationId: true, role: true } });
    return { token: await this.jwt.signAsync({ sub: u.id }), organizations };
  }
  /** Para usuarios que entraron con Google y todavía no tienen negocio. */
  @Post('business')
  async business(@Headers('authorization') h: string, @Body() b: BusinessDto) {
    let sub: string; try { sub = (await this.jwt.verifyAsync((h ?? '').replace('Bearer ', ''))).sub; } catch { throw new UnauthorizedException(); }
    if (!/^[a-z0-9-]{3,40}$/.test(b.slug) || (await this.db.organization.findUnique({ where: { slug: b.slug } }))) throw new ForbiddenException('Enlace inválido o en uso');
    const org = await this.db.$transaction(async (tx) => {
      const o = await tx.organization.create({ data: { name: b.businessName, slug: b.slug } });
      await tx.membership.create({ data: { userId: sub, organizationId: o.id, role: 'OWNER' } });
      await tx.professional.create({ data: { organizationId: o.id, name: 'Agenda principal' } });
      for (const weekday of [1, 2, 3, 4, 5, 6]) await tx.businessHour.create({ data: { organizationId: o.id, weekday, startMin: 540, endMin: 1140 } });
      return o;
    });
    return { organizationId: org.id };
  }
}
