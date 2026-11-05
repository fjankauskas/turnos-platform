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
  app.set('trust proxy', 1);          // detrás del proxy de Railway: así el límite de peticiones se aplica por cliente y no al proxy
  app.enableShutdownHooks();          // cierre ordenado (Prisma, colas) en cada redeploy
  // Orígenes permitidos: CORS_ORIGIN o APP_URL; admite varios separados por coma (ej. dominio de Vercel y un dominio propio). Sin barra final.
  const allowed = (process.env.CORS_ORIGIN ?? process.env.APP_URL ?? '').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean);
  console.log('CORS configurado:', {
  nodeEnv: process.env.NODE_ENV,
  allowed,
});
  app.enableCors({
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return cb(null, true);                                  // herramientas sin navegador (curl, webhooks)
      const o = origin.replace(/\/+$/, '');
      const dev = process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
      cb(null, allowed.includes(o) || dev);
    },
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.listen(Number(process.env.PORT ?? 4000), '0.0.0.0');   // Railway define PORT
}
bootstrap();
