import { IsIn } from 'class-validator';

export const APPLICATION_STATUSES = ['pending', 'approved'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export class UpdateApplicationStatusDto {
  @IsIn(APPLICATION_STATUSES)
  status!: ApplicationStatus;
}
