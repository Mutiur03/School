import {
  BadRequestException,
  Body,
  Controller,
  Cookies,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  adminLoginSchema,
  studentLoginSchema,
  studentPasswordResetCodeVerifySchema,
  studentPasswordResetRequestSchema,
  studentPasswordUpdateSchema,
  teacherLoginSchema,
  teacherPasswordResetCodeVerifySchema,
  teacherPasswordResetRequestSchema,
  teacherPasswordUpdateSchema,
  type AdminLoginData,
  type StudentLoginData,
  type StudentPasswordResetCodeVerifyData,
  type StudentPasswordResetRequestData,
  type StudentPasswordUpdateData,
  type TeacherLoginData,
  type TeacherPasswordResetCodeVerifyData,
  type TeacherPasswordResetRequestData,
  type TeacherPasswordUpdateData,
} from '@school/shared-schemas';
import type { NodeRequest as Request, NodeResponse as Response } from '@nestjs/platform-node';
import { Activity, NoActivity } from '../../common/activity/activity.decorator.js';
import { Auth } from '../../common/auth.guard.js';
import { CurrentUser, type AuthUser } from '../../common/current-user.decorator.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { SchoolOrSuperAdminHost } from '../../common/tenant-context.decorators.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { Limit } from '../../common/throttle.js';
import { clientInfoOf, clientIpOf } from './client-info.js';
import { IP_LOCATOR, type IpLocator } from './ip-locator.js';
import { clientOf, isSuperAdminHost, refreshTokenOf, sessionBody } from './auth-http.js';
import { AuthService } from './auth.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { clearRefreshToken } from './refresh-cookie.js';

/**
 * Tenant-host auth (the school comes from the host). Login and password reset are public;
 * refresh/logout (`/auth/sessions`) are also used on the super-admin host, where there is no
 * school (app.ts only requires a school OR a super-admin host for them).
 * Token transport: `authClientOf` (web cookie vs native body).
 */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly resets: PasswordResetService,
    private readonly attempts: LoginAttemptsService,
    @Inject(IP_LOCATOR) private readonly locator: IpLocator,
  ) {}

  private ownerOf(req: Request, user: AuthUser) {
    return {
      role: user.role,
      userId: user.id,
      schoolId: user.role === 'super_admin' ? null : (req.schoolId ?? null),
    };
  }

  // ── Login ──────────────────────────────────────────────────────────────────

  @Post('admin/sessions')
  @Activity('sign_in', 'signed_in', 'Signed in', { login: 'admin', detail: () => 'Admin login' })
  @HttpCode(200)
  @Limit('auth')
  async adminLogin(
    @SchoolId() schoolId: number,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodBodyPipe(adminLoginSchema)) dto: AdminLoginData,
  ) {
    const client = clientOf(req);
    const info = clientInfoOf(req, this.locator);
    const session = await this.attempts.run(
      { role: 'admin', schoolId, account: dto.username, ip: info.ip },
      () => this.auth.loginAdmin(schoolId, dto.username, dto.password, client, info),
    );
    return sessionBody(res, client, session);
  }

  @Post('teacher/sessions')
  @Activity('sign_in', 'signed_in', 'Signed in', {
    login: 'teacher',
    detail: () => 'Teacher login',
  })
  @HttpCode(200)
  @Limit('auth')
  async teacherLogin(
    @SchoolId() schoolId: number,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodBodyPipe(teacherLoginSchema)) dto: TeacherLoginData,
  ) {
    const client = clientOf(req);
    const info = clientInfoOf(req, this.locator);
    const session = await this.attempts.run(
      { role: 'teacher', schoolId, account: dto.email, ip: info.ip },
      () => this.auth.loginTeacher(schoolId, dto.email, dto.password, client, info),
    );
    return sessionBody(res, client, session);
  }

  @Post('student/sessions')
  @Activity('sign_in', 'signed_in', 'Signed in', {
    login: 'student',
    detail: () => 'Student login',
  })
  @HttpCode(200)
  @Limit('auth')
  async studentLogin(
    @SchoolId() schoolId: number,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodBodyPipe(studentLoginSchema)) dto: StudentLoginData,
  ) {
    const client = clientOf(req);
    const info = clientInfoOf(req, this.locator);
    const session = await this.attempts.run(
      { role: 'student', schoolId, account: dto.login_id, ip: info.ip },
      () => this.auth.loginStudent(schoolId, dto.login_id, dto.password, client, info),
    );
    return sessionBody(res, client, session);
  }

  // ── Refresh / logout (tenant host or super-admin host) ─────────────────────

  @Post('sessions/refresh')
  @NoActivity('keeps a session going')
  @HttpCode(200)
  @SchoolOrSuperAdminHost()
  @Limit('session')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Cookies('refreshToken') cookie?: string,
  ) {
    const client = clientOf(req);
    try {
      const session = await this.auth.refresh(
        refreshTokenOf(req, cookie, client),
        client,
        clientInfoOf(req, this.locator),
        {
          schoolId: req.schoolId,
          superAdminHost: await isSuperAdminHost(req),
        },
      );
      return sessionBody(res, client, session);
    } catch (error) {
      if (client === 'web' && error instanceof UnauthorizedException) clearRefreshToken(res);
      throw error;
    }
  }

  // ── Signed-in devices (any role, tenant host or super-admin host) ──────────

  @Get('sessions')
  @SchoolOrSuperAdminHost()
  @UseGuards(Auth())
  findAll(@Req() req: Request, @CurrentUser() user: AuthUser) {
    return this.auth.list(this.ownerOf(req, user), req.sid);
  }

  // Before `sessions/:id` so "others" is not parsed as an id.
  @Delete('sessions/others')
  @Activity('sign_in', 'changed', 'Signed out their other devices')
  @SchoolOrSuperAdminHost()
  @UseGuards(Auth())
  async removeOthers(@Req() req: Request, @CurrentUser() user: AuthUser) {
    if (!req.sid) throw new BadRequestException('Sign in again to manage sessions');
    await this.auth.revokeOthers(this.ownerOf(req, user), req.sid);
    return {};
  }

  @Delete('sessions/:id')
  @Activity('sign_in', 'changed', 'Signed out one of their devices')
  @SchoolOrSuperAdminHost()
  @UseGuards(Auth())
  async remove(
    @Req() req: Request,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.auth.revoke(this.ownerOf(req, user), id, req.sid);
    return {};
  }

  @Delete('sessions')
  @NoActivity('carries no access token, so no person')
  @SchoolOrSuperAdminHost()
  @Limit('session')
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Cookies('refreshToken') cookie?: string,
  ) {
    const client = clientOf(req);
    await this.auth.logout(refreshTokenOf(req, cookie, client), req.schoolId);
    if (client === 'web') clearRefreshToken(res);
    return {};
  }

  // ── Password reset (teacher by email, student by login id) ─────────────────

  @Post('teacher/password-reset/request')
  @NoActivity('a code was asked for, nothing changed')
  @HttpCode(200)
  @Limit('auth', 'passwordReset')
  requestTeacherReset(
    @SchoolId() schoolId: number,
    @Req() req: Request,
    @Body(new ZodBodyPipe(teacherPasswordResetRequestSchema)) dto: TeacherPasswordResetRequestData,
  ) {
    return this.resets.requestTeacher(schoolId, dto.email, clientIpOf(req));
  }

  @Post('teacher/password-reset/check-code')
  @NoActivity('a check')
  @HttpCode(200)
  @Limit('auth', 'passwordReset')
  async checkTeacherResetCode(
    @SchoolId() schoolId: number,
    @Req() req: Request,
    @Body(new ZodBodyPipe(teacherPasswordResetCodeVerifySchema))
    dto: TeacherPasswordResetCodeVerifyData,
  ) {
    await this.resets.checkTeacherCode(schoolId, dto.email, dto.code, clientIpOf(req));
    return null;
  }

  @Post('teacher/password-reset/verify')
  @Activity('sign_in', 'changed', 'Reset a password with a code', {
    detail: ({ body }) => `Teacher login ${body.email}`,
  })
  @HttpCode(200)
  @Limit('auth', 'passwordReset')
  async verifyTeacherReset(
    @SchoolId() schoolId: number,
    @Req() req: Request,
    @Body(new ZodBodyPipe(teacherPasswordUpdateSchema)) dto: TeacherPasswordUpdateData,
  ) {
    await this.resets.verifyTeacher(
      schoolId,
      dto.email,
      dto.code,
      dto.newPassword,
      clientIpOf(req),
    );
    return null;
  }

  @Post('student/password-reset/request')
  @NoActivity('a code was asked for, nothing changed')
  @HttpCode(200)
  @Limit('auth', 'passwordReset')
  requestStudentReset(
    @SchoolId() schoolId: number,
    @Req() req: Request,
    @Body(new ZodBodyPipe(studentPasswordResetRequestSchema)) dto: StudentPasswordResetRequestData,
  ) {
    return this.resets.requestStudent(schoolId, dto.login_id, clientIpOf(req));
  }

  @Post('student/password-reset/check-code')
  @NoActivity('a check')
  @HttpCode(200)
  @Limit('auth', 'passwordReset')
  async checkStudentResetCode(
    @SchoolId() schoolId: number,
    @Req() req: Request,
    @Body(new ZodBodyPipe(studentPasswordResetCodeVerifySchema))
    dto: StudentPasswordResetCodeVerifyData,
  ) {
    await this.resets.checkStudentCode(schoolId, dto.login_id, dto.code, clientIpOf(req));
    return null;
  }

  @Post('student/password-reset/verify')
  @Activity('sign_in', 'changed', 'Reset a password with a code', {
    detail: ({ body }) => `Student login ${body.login_id}`,
  })
  @HttpCode(200)
  @Limit('auth', 'passwordReset')
  async verifyStudentReset(
    @SchoolId() schoolId: number,
    @Req() req: Request,
    @Body(new ZodBodyPipe(studentPasswordUpdateSchema)) dto: StudentPasswordUpdateData,
  ) {
    await this.resets.verifyStudent(
      schoolId,
      dto.login_id,
      dto.code,
      dto.newPassword,
      clientIpOf(req),
    );
    return null;
  }
}
