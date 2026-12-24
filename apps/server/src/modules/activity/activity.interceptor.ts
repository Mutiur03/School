import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { NodeRequest as Request } from '@nestjs/platform-node';
import { Observable, tap } from 'rxjs';
import type { PrismaClient } from '@/generated/prisma/client.js';
import logger from '@/utils/logger.js';
import {
  ACTIVITY,
  type ActivityContext,
  type ActivitySpec,
  type ActivityValue,
} from '../../common/activity/activity.decorator.js';
import { runWithActivityNotes, type ActivityNotes } from '../../common/activity/activity-notes.js';
import { difference } from '../../common/activity/values.js';
import { PRISMA } from '../../common/prisma.module.js';
import { LOGIN_FAILED } from '../auth/password-check.js';
import { ActivityRecorder, actorOf } from './activity.recorder.js';

/**
 * Records every handler marked `@Activity()` after it succeeded. Global and innermost, so it sees
 * what the handler returned. Handlers without the mark (all reads) pass straight through.
 */
@Injectable()
export class ActivityInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly recorder: ActivityRecorder,
    @Inject(PRISMA) private readonly db: PrismaClient,
  ) {}

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const spec =
      ctx.getType() === 'http'
        ? this.reflector.get<ActivitySpec | undefined>(ACTIVITY, ctx.getHandler())
        : undefined;
    if (!spec) return next.handle();

    const req = ctx.switchToHttp().getRequest<Request>();
    const context: ActivityContext = {
      db: this.db,
      schoolId: req.schoolId ?? null,
      params: (req.params ?? {}) as Record<string, string>,
      body: req.body ?? {},
    };
    if (spec.target) {
      // Read now: after a delete the name is gone. A failure here never stops the save.
      context.target = await spec.target(context).catch((error) => {
        logger.warn('[activity] target not read', { error: String(error) });
        return null;
      });
    }

    const before = await spec.values?.(context).catch((error) => {
      logger.warn('[activity] old values not read', { error: String(error) });
      return undefined;
    });

    const notes: ActivityNotes = {};
    // The handler runs on subscribe, so that is what has to happen inside the notes' context.
    const handled = new Observable((subscriber) =>
      runWithActivityNotes(notes, () => next.handle().subscribe(subscriber)),
    );
    return handled.pipe(
      tap({
        next: (result) =>
          this.recorder.later(() => this.record(spec, req, { ...context, result }, notes, before)),
        error: (error) => {
          const { login } = spec;
          if (!login || !(error instanceof UnauthorizedException)) return;
          if (error.message !== LOGIN_FAILED) return;
          this.recorder.later(() =>
            this.recorder.failedSignIn(req, login, context.schoolId, context.body),
          );
        },
      }),
    );
  }

  private async record(
    spec: ActivitySpec,
    req: Request,
    context: ActivityContext,
    notes: ActivityNotes,
    before?: ActivityValue[],
  ) {
    if (spec.when && !spec.when(context)) return;
    const detail = notes.detail ?? (spec.detail ? await spec.detail(context) : context.target);
    await this.recorder.write(
      req,
      {
        schoolId: spec.school ? spec.school(context) : context.schoolId,
        actor: actorOf(spec.login ? context.result?.user : req.user),
        area: spec.area,
        action: spec.action,
        title: typeof spec.title === 'function' ? spec.title(context) : spec.title,
        detail,
        changes:
          notes.changes ??
          (before && spec.values ? difference(before, await spec.values(context)) : undefined),
      },
      { withIp: spec.area === 'sign_in' },
    );
  }
}
