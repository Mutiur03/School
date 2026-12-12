-- Which notice a guardian text was sent about, so a notice can show its own delivery.
ALTER TABLE "sms_logs" ADD COLUMN "notice_id" INTEGER;
ALTER TABLE "sms_logs"
  ADD CONSTRAINT "sms_logs_notice_id_fkey"
  FOREIGN KEY ("notice_id") REFERENCES "notices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "sms_logs_notice_id_idx" ON "sms_logs"("notice_id");
