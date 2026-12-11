import { Body, Controller, HttpCode, Post, Put, StreamableFile, UseGuards } from '@nestjs/common';
import {
  rotatePasswordsBulkRequestSchema,
  studentChangePasswordSchema,
} from '@school/shared-schemas';
import type { z } from 'zod';
import { Auth } from '../../../common/auth.guard.js';
import { CurrentUser } from '../../../common/current-user.decorator.js';
import type { AuthUser } from '../../../common/current-user.decorator.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import { XLSX_MIME } from '../student.shared.js';
import { StudentCredentialsService } from './student-credentials.service.js';

@Controller('students')
export class StudentCredentialsController {
  constructor(private readonly credentials: StudentCredentialsService) {}

  /** Admin: new passwords for the listed students, answered as an `.xlsx`. */
  @Post('password-rotations')
  @HttpCode(200)
  @UseGuards(Auth('admin'))
  async rotate(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(rotatePasswordsBulkRequestSchema))
    body: z.infer<typeof rotatePasswordsBulkRequestSchema>,
  ) {
    const buffer = await this.credentials.rotatePasswords(schoolId, body.studentIds);
    return new StreamableFile(buffer, {
      type: XLSX_MIME,
      disposition: 'attachment; filename=rotated_passwords.xlsx',
    });
  }

  /** The signed-in student changes their own password. */
  @Put('me/password')
  @UseGuards(Auth('student'))
  async changeOwn(
    @SchoolId() schoolId: number,
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(studentChangePasswordSchema))
    body: z.infer<typeof studentChangePasswordSchema>,
  ) {
    await this.credentials.changePassword(
      schoolId,
      user.id,
      body.currentPassword,
      body.newPassword,
    );
  }
}
