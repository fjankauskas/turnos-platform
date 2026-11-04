import { BadRequestException, Body, Controller, ForbiddenException, Param, Patch, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsArray, IsOptional, IsString, MaxLength, ArrayMaxSize } from 'class-validator';
import { randomUUID } from 'crypto';
import { mkdir, readdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { PrismaService } from '../common/prisma.service';
import { OrgGuard, Roles } from '../auth/org.guard';
import { audit } from '../common/audit';
import { cleanUrl, REEL_RE, uploadDir } from '../common/media';

class ProfileDto {
  @IsOptional() @IsString() @MaxLength(500) logoUrl?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) coverUrls?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(6) @IsString({ each: true }) reelUrls?: string[];
  @IsOptional() @IsString() @MaxLength(30) contactPhone?: string;
  @IsOptional() @IsString() @MaxLength(200) address?: string;
  @IsOptional() @IsString() @MaxLength(300) instagramUrl?: string;
  @IsOptional() @IsString() @MaxLength(300) websiteUrl?: string;
  @IsOptional() @IsString() @MaxLength(500) googleMapsUrl?: string;
  @IsOptional() @IsString() @MaxLength(200) googlePlaceId?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) reviews?: { author: string; rating: number; text: string; when?: string }[];
}

/** Perfil público del negocio y subida de imágenes. */
@Controller('orgs/:orgId') @UseGuards(OrgGuard)
export class MediaController {
  constructor(private db: PrismaService) {}

  @Post('media') @Roles('OWNER', 'ADMIN')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 3 * 1024 * 1024, files: 1 } }))
  async upload(@Param('orgId') o: string, @UploadedFile() file: { buffer: Buffer }) {
    if (!file?.buffer) throw new BadRequestException('Elegí una imagen');
    const b = file.buffer; let ext = '';   // se valida el contenido real del archivo, no solo la extensión
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ext = 'jpg';
    else if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ext = 'png';
    else if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') ext = 'webp';
    if (!ext) throw new BadRequestException('Solo se aceptan imágenes JPG, PNG o WebP de hasta 3 MB');
    const dir = join(uploadDir(), o); await mkdir(dir, { recursive: true });
    if ((await readdir(dir)).length >= 200) throw new ForbiddenException('Alcanzaste el límite de imágenes del negocio');
    const name = `${randomUUID()}.${ext}`; await writeFile(join(dir, name), b);
    return { url: `/media/${o}/${name}` };
  }

  @Patch('profile') @Roles('OWNER', 'ADMIN')
  async profile(@Param('orgId') o: string, @Body() b: ProfileDto, @Req() r: any) {
    const txt = (v: string | undefined, max: number) => (v === undefined ? undefined : v.trim().slice(0, max) || null);
    const data: any = {};
    if (b.logoUrl !== undefined) data.logoUrl = cleanUrl(b.logoUrl);
    if (b.coverUrls) data.coverUrls = b.coverUrls.map((u) => cleanUrl(u)).filter(Boolean);
    if (b.reelUrls) { if (b.reelUrls.some((u) => u && !REEL_RE.test(u.trim()))) throw new BadRequestException('Un reel no tiene un enlace válido de Instagram'); data.reelUrls = b.reelUrls.map((u) => u.trim()).filter(Boolean); }
    if (b.contactPhone !== undefined) data.contactPhone = b.contactPhone.replace(/[^0-9+]/g, '').slice(0, 20) || null;
    if (b.address !== undefined) data.address = txt(b.address, 200);
    for (const k of ['instagramUrl', 'websiteUrl', 'googleMapsUrl'] as const) if (b[k] !== undefined) data[k] = cleanUrl(b[k], 500);
    if (b.googlePlaceId !== undefined) data.googlePlaceId = /^[A-Za-z0-9_-]{10,200}$/.test(b.googlePlaceId.trim()) ? b.googlePlaceId.trim() : null;
    if (b.reviews) data.reviews = b.reviews.slice(0, 10).map((x) => ({ author: String(x.author ?? '').trim().slice(0, 80), rating: Math.min(5, Math.max(1, Math.round(+x.rating || 5))), text: String(x.text ?? '').trim().slice(0, 500), when: x.when ? String(x.when).slice(0, 40) : undefined })).filter((x) => x.author && x.text);
    await audit(this.db, { organizationId: o, userId: r.user.id, action: 'org.profile' });
    await this.db.organization.update({ where: { id: o }, data });
    return { ok: true };
  }
}
