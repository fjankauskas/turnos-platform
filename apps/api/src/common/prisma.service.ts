import { Global, Injectable, Module, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit() {
    try { await this.$connect(); }
    catch (e: any) {
      console.error('\n[ERROR] No se pudo conectar a PostgreSQL (' + (process.env.DATABASE_URL ?? '').replace(/:[^:@/]+@/, ':***@') + ').');
      console.error('        1) Abrí Docker Desktop  2) Corré: docker compose up -d  3) Verificá con: docker compose ps\n');
      throw e;
    }
  }
}
@Global() @Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
