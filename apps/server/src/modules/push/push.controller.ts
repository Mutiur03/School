import { BadRequestException, Body, Controller, Delete, Put, Req, UseGuards } from '@nestjs/common';
import type { NodeRequest as Request } from '@nestjs/platform-node';
import { pushDeviceSchema, type PushDeviceData } from '@school/shared-schemas';
import { NoActivity } from '../../common/activity/activity.decorator.js';
import { Auth } from '../../common/auth.guard.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import type { AuthUser } from '../../common/current-user.decorator.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { PushService } from './push.service.js';

const familyOf = (req: Request) => {
  if (!req.sid) throw new BadRequestException('Sign in again to use notifications');
  return req.sid;
};

/** Push notifications for the phone making the request. `current` = the sign-in it uses. */
@Controller('push-devices')
@UseGuards(Auth('admin', 'teacher', 'student'))
export class PushController {
  constructor(private readonly push: PushService) {}

  /** Turned on, a new token, or other choices. The app repeats it on every start. */
  @Put('current')
  @NoActivity('repeated on every app start')
  async register(
    @SchoolId() schoolId: number,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Body(new ZodBodyPipe(pushDeviceSchema)) dto: PushDeviceData,
  ) {
    await this.push.register(
      { schoolId, role: user.role, userId: user.id, familyId: familyOf(req) },
      dto,
    );
    return null;
  }

  @Delete('current')
  @NoActivity('a setting of the phone')
  async remove(@SchoolId() schoolId: number, @Req() req: Request) {
    await this.push.remove(schoolId, familyOf(req));
    return null;
  }
}
