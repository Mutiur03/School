import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  addAdminSchema,
  setupSuperAdminSchema,
  superAdminLoginSchema,
  type AddAdminData,
} from '@school/shared-schemas';
import type { NodeRequest as Request, NodeResponse as Response } from '@nestjs/platform-node';
import type { z } from 'zod';
import { assertSuperAdminHostAllowed } from '@/utils/superAdminDomain.js';
import { Activity } from '../../common/activity/activity.decorator.js';
import { inPath } from '../../common/activity/targets.js';
import { Auth } from '../../common/auth.guard.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { platformAccessCode } from '../school-codes/platform-code.js';
import { Limit } from '../../common/throttle.js';
import { clientOf, sessionBody } from './auth-http.js';
import { clientInfoOf } from './client-info.js';
import { IP_LOCATOR, type IpLocator } from './ip-locator.js';
import { AuthService } from './auth.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { PlatformAuthService } from './platform-auth.service.js';
import { PreTenant } from '../../common/tenant-context.decorators.js';

/**
 * Super-admin auth + school admin accounts. Pre-tenant (`@PreTenant()`): `TenantGuard` skips the
 * tenant lookup, so no school context exists here; the school is the `:id` in the path.
 * Refresh/logout of a super-admin session use the shared `/auth/sessions` routes.
 */
@Controller('platform')
@PreTenant()
export class PlatformAuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly platform: PlatformAuthService,
    private readonly attempts: LoginAttemptsService,
    @Inject(IP_LOCATOR) private readonly locator: IpLocator,
  ) {}

  @Post('super-admins')
  @Activity('sign_in', 'added', 'Set up a super admin', { detail: ({ body }) => body.email })
  @Limit('auth')
  async setup(
    @Req() req: Request,
    @Body(new ZodBodyPipe(setupSuperAdminSchema)) dto: z.infer<typeof setupSuperAdminSchema>,
  ) {
    await assertSuperAdminHostAllowed(req);
    return this.platform.setupSuperAdmin(dto.email, dto.token);
  }

  @Post('sessions')
  @Activity('sign_in', 'signed_in', 'Signed in', {
    login: 'super_admin',
    detail: () => 'Super admin login',
  })
  @HttpCode(200)
  @Limit('auth')
  async login(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodBodyPipe(superAdminLoginSchema)) dto: z.infer<typeof superAdminLoginSchema>,
  ) {
    await assertSuperAdminHostAllowed(req);
    const client = clientOf(req);
    const info = clientInfoOf(req, this.locator);
    const session = await this.attempts.run(
      { role: 'super_admin', schoolId: null, account: dto.email, ip: info.ip },
      () => this.auth.loginSuperAdmin(dto.email, dto.password, client, info),
    );
    return sessionBody(res, client, session);
  }

  /** The platform access code a signed-in super admin shows as a QR. `null` when unset. */
  @Get('access-code')
  @Header('Cache-Control', 'no-store')
  @UseGuards(Auth('super_admin'))
  accessCode() {
    return { code: platformAccessCode() };
  }

  @Get('schools/:id/admins')
  @UseGuards(Auth('super_admin'))
  listAdmins(@Param('id', ParseIntPipe) id: number) {
    return this.platform.listAdmins(id);
  }

  @Post('schools/:id/admins')
  @Activity('sign_in', 'added', 'Added an admin login', {
    school: inPath,
    detail: ({ body }) => body.username,
  })
  @Limit('auth')
  @UseGuards(Auth('super_admin'))
  addAdmin(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(addAdminSchema)) dto: AddAdminData,
  ) {
    return this.platform.addAdmin(id, dto.username, dto.password);
  }

  @Delete('schools/:id/admins/:adminId')
  @Activity('sign_in', 'deleted', 'Deleted an admin login', {
    school: inPath,
    detail: ({ result }) => result?.username,
  })
  @UseGuards(Auth('super_admin'))
  removeAdmin(
    @Param('id', ParseIntPipe) id: number,
    @Param('adminId', ParseIntPipe) adminId: number,
  ) {
    return this.platform.deleteAdmin(id, adminId);
  }
}
