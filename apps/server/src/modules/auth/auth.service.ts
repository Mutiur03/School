import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import bcrypt from 'bcrypt';
import type { AuthSessionItem } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../common/prisma.module.js';
import {
  newTokenId,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  type AuthClient,
} from './auth-tokens.js';
import { AuthSessionStore, type SessionOwner } from './auth-sessions.js';
import type { ClientInfo } from './client-info.js';
import { LoginAlertService } from './login-alert.service.js';

export type AuthUser = {
  id: number;
  role: string;
  username?: string | null;
  email?: string | null;
  login_id?: bigint | null;
  tokenVersion?: number | null;
};

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  user: Record<string, unknown>;
};

const joinAddress = (s: {
  village?: string | null;
  post_office?: string | null;
  upazila?: string | null;
  district?: string | null;
}) => [s.village, s.post_office, s.upazila, s.district].filter(Boolean).join(', ');

/** Login / refresh / logout for admin, teacher, student (tenant host) and super_admin (platform host). */
@Injectable()
export class AuthService {
  private readonly sessions: AuthSessionStore;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly alerts: LoginAlertService,
  ) {
    this.sessions = new AuthSessionStore(prisma);
  }

  async loginAdmin(
    schoolId: number,
    username: string,
    password: string,
    client: AuthClient,
    info: ClientInfo,
  ): Promise<AuthSession> {
    const user = await this.prisma.admin.findFirst({ where: { username, school_id: schoolId } });
    if (!user) throw new UnauthorizedException('Admin not found');
    if (!user.password) throw new UnauthorizedException('Invalid credentials (no password set)');
    if (!(await bcrypt.compare(password, user.password))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const tokens = await this.issueTokens(
      { ...user, role: 'admin' },
      { schoolId, client, info, alert: true },
    );
    return { ...tokens, user: { id: user.id, role: 'admin', username: user.username } };
  }

  async loginSuperAdmin(
    email: string,
    password: string,
    client: AuthClient,
    info: ClientInfo,
  ): Promise<AuthSession> {
    const user = await this.prisma.superAdmin.findUnique({ where: { email } });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const tokens = await this.issueTokens(
      { ...user, role: 'super_admin' },
      { schoolId: null, client, info, alert: true },
    );
    return { ...tokens, user: { id: user.id, role: 'super_admin', email: user.email } };
  }

  async loginStudent(
    schoolId: number,
    loginId: string,
    password: string,
    client: AuthClient,
    info: ClientInfo,
  ): Promise<AuthSession> {
    const loginIdInt = parseInt(loginId, 10);
    if (Number.isNaN(loginIdInt)) throw new BadRequestException('Invalid login ID format');

    const student = await this.prisma.students.findFirst({
      where: { login_id: loginIdInt, school_id: schoolId },
    });
    if (!student) throw new UnauthorizedException('Invalid login id');
    if (!student.password) throw new UnauthorizedException('Invalid credentials');
    if (!(await bcrypt.compare(password, student.password))) {
      throw new UnauthorizedException('Invalid password');
    }

    const tokens = await this.issueTokens(
      { ...student, role: 'student' },
      { schoolId, client, info, alert: true },
    );
    return {
      ...tokens,
      user: {
        id: student.id,
        role: 'student',
        name: student.name,
        login_id: student.login_id.toString(),
        father_phone: student.father_phone,
        mother_phone: student.mother_phone,
        village: student.village,
        post_office: student.post_office,
        upazila: student.upazila,
        district: student.district,
        address: joinAddress(student),
        image: student.image,
      },
    };
  }

  async loginTeacher(
    schoolId: number,
    email: string,
    password: string,
    client: AuthClient,
    info: ClientInfo,
  ): Promise<AuthSession> {
    const user = await this.prisma.teachers.findFirst({
      where: { email, available: true, school_id: schoolId },
      include: { levels: { where: { year: new Date().getFullYear() } } },
    });
    if (!user?.password || !(await bcrypt.compare(password, user.password))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const tokens = await this.issueTokens(
      { ...user, role: 'teacher' },
      { schoolId, client, info, alert: true },
    );
    return {
      ...tokens,
      user: {
        id: user.id,
        role: 'teacher',
        name: user.name,
        email: user.email,
        phone: user.phone,
        designation: user.designation,
        address: user.address,
        image: user.image,
        signature: user.signature,
        levels: user.levels,
      },
    };
  }

  /**
   * `schoolId` is the tenant of the request host (undefined on the super-admin host);
   * `superAdminHost` says whether the host is allowed to hold super_admin sessions.
   */
  async refresh(
    token: string | undefined,
    client: AuthClient,
    info: ClientInfo,
    ctx: { schoolId?: number; superAdminHost: boolean },
  ): Promise<AuthSession> {
    if (!token) throw new UnauthorizedException('Unauthorized');

    const payload = verifyRefreshToken(token);
    // Legacy (pre-rotation) refresh tokens only ever lived in web cookies.
    if (!payload || (payload.typ === 'legacy' && client !== 'web')) {
      throw new UnauthorizedException('Unauthorized');
    }

    let user: any = null;
    if (payload.role === 'super_admin') {
      if (!ctx.superAdminHost) {
        throw new ForbiddenException('Access denied: Invalid host for super admin');
      }
      user = await this.prisma.superAdmin.findUnique({ where: { id: payload.id } });
    } else {
      const { schoolId } = ctx;
      if (!schoolId) throw new BadRequestException('School context missing');
      const where = { id: payload.id, school_id: schoolId };
      if (payload.role === 'admin') user = await this.prisma.admin.findFirst({ where });
      else if (payload.role === 'student') user = await this.prisma.students.findFirst({ where });
      else if (payload.role === 'teacher') {
        user = await this.prisma.teachers.findFirst({
          where,
          include: { levels: { where: { year: new Date().getFullYear() } } },
        });
      }
    }

    if (!user || payload.version !== (user.tokenVersion || 0)) {
      throw new UnauthorizedException('Unauthorized');
    }

    const schoolId: number | null = payload.role === 'super_admin' ? null : user.school_id;
    if (payload.typ === 'refresh' && payload.sch !== schoolId) {
      throw new UnauthorizedException('Unauthorized');
    }

    let familyId: string | undefined;
    let jti: string | undefined;
    // Rotation keeps the device id of the session it continues when this request has none.
    let refreshInfo = info;
    if (payload.typ === 'refresh') {
      const owner = { role: payload.role, userId: user.id, schoolId };
      const rotated = await this.sessions.rotate(owner, client, payload.jti, newTokenId());
      if (rotated.status !== 'rotated') throw new UnauthorizedException('Unauthorized');
      familyId = rotated.familyId;
      jti = rotated.jti;
      refreshInfo = { ...info, deviceId: info.deviceId ?? rotated.deviceId };
    }

    const tokens = await this.issueTokens(
      { ...user, role: payload.role },
      { schoolId, client, info: refreshInfo, familyId, jti },
    );

    const responseUser: Record<string, unknown> = {
      id: user.id,
      role: payload.role,
      name: user.name,
      email: user.email,
    };
    if (payload.role === 'admin') {
      responseUser.username = user.username;
    } else if (payload.role === 'teacher') {
      Object.assign(responseUser, {
        phone: user.phone,
        designation: user.designation,
        address: user.address,
        image: user.image,
        signature: user.signature,
        levels: user.levels,
      });
    } else if (payload.role === 'student') {
      Object.assign(responseUser, {
        login_id: user.login_id.toString(),
        phone: user.father_phone,
        father_phone: user.father_phone,
        mother_phone: user.mother_phone,
        village: user.village,
        post_office: user.post_office,
        upazila: user.upazila,
        district: user.district,
        address: joinAddress(user),
        image: user.image,
      });
    }

    return { ...tokens, user: responseUser };
  }

  async list(owner: SessionOwner, currentFamilyId?: string): Promise<AuthSessionItem[]> {
    const rows = await this.sessions.list(owner);
    return rows.map((r) => ({
      id: r.family_id,
      device: (r.device as AuthSessionItem['device']) ?? null,
      ip: r.ip,
      location: r.location,
      created_at: r.created_at.toISOString(),
      last_used_at: r.last_used_at.toISOString(),
      client: r.client as AuthSessionItem['client'],
      current: r.family_id === currentFamilyId,
    }));
  }

  async revoke(owner: SessionOwner, familyId: string, currentFamilyId?: string) {
    if (familyId === currentFamilyId) {
      throw new BadRequestException('Cannot revoke the current session; log out instead');
    }
    if ((await this.sessions.revokeOne(owner, familyId)) === 0) {
      throw new NotFoundException('Session not found');
    }
  }

  async revokeOthers(owner: SessionOwner, currentFamilyId: string) {
    await this.sessions.revokeOthers(owner, currentFamilyId);
  }

  /** Always succeeds: an invalid/expired token is ignored (logout is best-effort cleanup). */
  async logout(token: string | undefined, schoolId?: number) {
    if (!token) return;

    try {
      const decoded = verifyRefreshToken(token);
      if (!decoded) return;

      // Revoke the token's session family, but only for the tenant of this host.
      if (
        decoded.typ === 'refresh' &&
        (decoded.role === 'super_admin' ? decoded.sch === null : decoded.sch === schoolId)
      ) {
        await this.sessions.revokeByJti(
          { role: decoded.role, userId: decoded.id, schoolId: decoded.sch },
          decoded.jti,
        );
      }

      const data = { tokenVersion: { increment: 1 } };
      if (decoded.role === 'super_admin') {
        await this.prisma.superAdmin.update({ where: { id: decoded.id }, data });
        return;
      }

      if (!schoolId) return;
      const where = { id: decoded.id, school_id: schoolId };
      if (decoded.role === 'admin') await this.prisma.admin.updateMany({ where, data });
      else if (decoded.role === 'student') await this.prisma.students.updateMany({ where, data });
      else if (decoded.role === 'teacher') await this.prisma.teachers.updateMany({ where, data });
    } catch {
      // Ignore invalid/expired token during logout cleanup.
    }
  }

  /**
   * Sign an access + refresh token pair and record the refresh token's session row. `schoolId`
   * is the tenant verified from the request host (null for super_admin). Pass familyId/jti from
   * a rotation to continue that family; omit them on login to start a new one. `alert` (login
   * only) sends the new-device email in the background.
   */
  async issueTokens(
    user: AuthUser,
    ctx: {
      schoolId: number | null;
      client: AuthClient;
      info: ClientInfo;
      familyId?: string;
      jti?: string;
      alert?: boolean;
    },
  ) {
    const owner = { role: user.role, userId: user.id, schoolId: ctx.schoolId };
    const session = await this.sessions.create(owner, ctx.client, ctx.info, ctx.familyId, ctx.jti);
    if (ctx.alert) void this.alerts.notify(owner, user.email, ctx.info, session.familyId);
    const accessToken = signAccessToken({
      id: user.id,
      role: user.role,
      sch: ctx.schoolId,
      sid: session.familyId,
      username: user.username,
      email: user.email,
      login_id: user.login_id == null ? user.login_id : String(user.login_id),
    });
    const refreshToken = signRefreshToken(
      {
        id: user.id,
        role: user.role,
        version: user.tokenVersion || 0,
        sch: ctx.schoolId,
        fam: session.familyId,
      },
      session.jti,
    );
    return { accessToken, refreshToken };
  }
}
