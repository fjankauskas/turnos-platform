import './env';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { mkdirSync } from 'fs';
import { uploadDir } from './common/media';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));   // permite que la web (otro puerto) muestre las imágenes
  mkdirSync(uploadDir(), { recursive: true });
  app.useStaticAssets(uploadDir(), { prefix: '/media/', maxAge: '7d', index: false, setHeaders: (res: any) => res.setHeader('X-Content-Type-Options', 'nosniff') });
  const allowed = (process.env.APP_URL ?? '').replace(/\/+$/, '');
  app.enableCors({
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return cb(null, true);                                  // herramientas sin navegador (curl, webhooks)
      const o = origin.replace(/\/+$/, '');
      const dev = process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
      cb(null, o === allowed || dev);
    },
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.listen(4000);
}
bootstrap();
