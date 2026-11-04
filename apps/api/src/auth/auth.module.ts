import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { OrgGuard } from './org.guard';
import { AccountController, AccountService } from './account.controller';
import { PrismaModule } from '../common/prisma.service';
@Global()
@Module({
  imports: [PrismaModule, JwtModule.register({ global: true, secret: process.env.JWT_SECRET, signOptions: { expiresIn: '12h' } })],
  controllers: [AuthController, AccountController], providers: [OrgGuard, AccountService], exports: [OrgGuard, AccountService],
})
export class AuthModule {}
