import { Module, RequestMethod } from '@nestjs/common';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { RequestLoggerMiddleware } from './common/middleware/request-logger.middleware.js';
import { RlsContextMiddleware } from './common/middleware/rls-context.middleware.js';
import { CoreModule } from './common/core.module.js';
import { PrismaModule } from './common/prisma.module.js';
import { ActivityModule } from './modules/activity/activity.module.js';
import { AccountsModule } from './modules/accounts/accounts.module.js';
import { FeesModule } from './modules/fees/fees.module.js';
import { HolidayModule } from './modules/holiday/holiday.module.js';
import { CertificateModule } from './modules/certificate/certificate.module.js';
import { CertificateApplicationModule } from './modules/certificate-application/certificate-application.module.js';
import { LiveModule } from './modules/live/live.module.js';
import { MarksModule } from './modules/marks/marks.module.js';
import { MarksheetsModule } from './modules/marksheets/marksheets.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { PromotionModule } from './modules/promotion/promotion.module.js';
import { PublicResultsModule } from './modules/public-results/public-results.module.js';
import { ExamResultFilesModule } from './modules/exam-result-files/exam-result-files.module.js';
import { SchoolClassesModule } from './modules/school-classes/school-classes.module.js';
import { LevelModule } from './modules/level/level.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { NoticeModule } from './modules/notice/notice.module.js';
import { EventsModule } from './modules/events/events.module.js';
import { CitizenCharterModule } from './modules/citizen-charter/citizen-charter.module.js';
import { SyllabusModule } from './modules/syllabus/syllabus.module.js';
import { ClassRoutineModule } from './modules/class-routine/class-routine.module.js';
import { StaffModule } from './modules/staff/staff.module.js';
import { GalleryModule } from './modules/gallery/gallery.module.js';
import { SmsSettingsModule } from './modules/sms-settings/sms-settings.module.js';
import { SmsLogsModule } from './modules/sms-logs/sms-logs.module.js';
import { SmsSendsModule } from './modules/sms-sends/sms-sends.module.js';
import { AppUsageModule } from './modules/app-usage/app-usage.module.js';
import { SmsTopupsModule } from './modules/sms-topups/sms-topups.module.js';
import { SchoolCodesModule } from './modules/school-codes/school-codes.module.js';
import { SchoolModule } from './modules/school/school.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { MetricsModule } from './modules/metrics/metrics.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { ExamModule } from './modules/exam/exam.module.js';
import { ExamTypeModule } from './modules/exam-type/exam-type.module.js';
import { SubjectModule } from './modules/subject/subject.module.js';
import { TeacherModule } from './modules/teacher/teacher.module.js';
import { StudentModule } from './modules/student/student.module.js';
import { AttendanceModule } from './modules/attendance/attendance.module.js';
import { AdmissionModule } from './modules/admission/admission.module.js';
import { VisitorPingsModule } from './modules/visitor-pings/visitor-pings.module.js';
import { RegistrationModule } from './modules/registration/registration.module.js';

/** Every route of the API. */
@Module({
  imports: [
    PrismaModule,
    CoreModule,
    ActivityModule,
    HolidayModule,
    AccountsModule,
    FeesModule,
    MarksModule,
    MarksheetsModule,
    LiveModule,
    NotificationsModule,
    PublicResultsModule,
    ExamResultFilesModule,
    PromotionModule,
    CertificateModule,
    CertificateApplicationModule,
    SchoolCodesModule,
    LevelModule,
    SchoolClassesModule,
    DashboardModule,
    NoticeModule,
    EventsModule,
    CitizenCharterModule,
    SyllabusModule,
    ClassRoutineModule,
    StaffModule,
    GalleryModule,
    SmsSettingsModule,
    SmsLogsModule,
    SmsSendsModule,
    SmsTopupsModule,
    AppUsageModule,
    SchoolModule,
    HealthModule,
    MetricsModule,
    AuthModule,
    ExamModule,
    ExamTypeModule,
    SubjectModule,
    TeacherModule,
    StudentModule,
    AttendanceModule,
    AdmissionModule,
    RegistrationModule,
    VisitorPingsModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestLoggerMiddleware, RlsContextMiddleware)
      .forRoutes({ path: '{*splat}', method: RequestMethod.ALL });
  }
}
