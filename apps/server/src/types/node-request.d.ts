import type { admin, students, SuperAdmin, teachers } from '@/generated/prisma/client.js';

declare module '@nestjs/platform-node' {
  interface NodeRequest {
    schoolId?: number;
    /** Session family of the bearer access token (absent on legacy tokens). */
    sid?: string;
    user?: (
      | admin
      | (students & { role: string })
      | (SuperAdmin & { role: string })
      | (teachers & { role: string })
    ) & { role: string };
  }
}
