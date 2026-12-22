import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { PlatformAuthController } from './platform-auth.controller.js';
import { PlatformAuthService } from './platform-auth.service.js';
import { AuthSessionsPurgeService } from './auth-sessions-purge.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { LoginAlertService } from './login-alert.service.js';
import { IP_LOCATOR, sharedIpLocator } from './ip-locator.js';

@Module({
  controllers: [AuthController, PlatformAuthController],
  providers: [
    { provide: IP_LOCATOR, useFactory: sharedIpLocator },
    AuthService,
    AuthSessionsPurgeService,
    LoginAlertService,
    LoginAttemptsService,
    PasswordResetService,
    PlatformAuthService,
  ],
})
export class AuthModule {}
