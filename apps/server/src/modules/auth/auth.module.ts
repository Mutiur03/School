import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { PlatformAuthController } from './platform-auth.controller.js';
import { PlatformAuthService } from './platform-auth.service.js';

@Module({
  controllers: [AuthController, PlatformAuthController],
  providers: [AuthService, PasswordResetService, PlatformAuthService],
})
export class AuthModule {}
