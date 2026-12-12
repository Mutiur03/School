-- A school admin asks the platform for more texts; a super admin approves or declines.
-- CreateTable
CREATE TABLE "sms_topup_requests" (
    "id" SERIAL NOT NULL,
    "school_id" INTEGER NOT NULL DEFAULT app.current_school_id(),
    "amount" INTEGER NOT NULL,
    "note" VARCHAR(500),
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "requested_by_id" INTEGER,
    "requested_by_name" VARCHAR(150),
    "decided_by_id" INTEGER,
    "decision_note" VARCHAR(500),
    "decided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sms_topup_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sms_topup_requests_school_id_created_at_idx" ON "sms_topup_requests"("school_id", "created_at");

-- CreateIndex
CREATE INDEX "sms_topup_requests_status_idx" ON "sms_topup_requests"("status");

-- AddForeignKey
ALTER TABLE "sms_topup_requests" ADD CONSTRAINT "sms_topup_requests_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE public.sms_topup_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_topup_requests FORCE ROW LEVEL SECURITY;
CREATE TRIGGER trg_sms_topup_requests_set_school_id
  BEFORE INSERT ON public.sms_topup_requests
  FOR EACH ROW EXECUTE FUNCTION app.set_school_id_from_rls_context();
CREATE POLICY rls_sms_topup_requests_select ON public.sms_topup_requests
  FOR SELECT USING (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_sms_topup_requests_insert ON public.sms_topup_requests
  FOR INSERT WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_sms_topup_requests_update ON public.sms_topup_requests
  FOR UPDATE USING (app.is_super_admin() OR school_id = app.current_school_id())
  WITH CHECK (app.is_super_admin() OR school_id = app.current_school_id());
CREATE POLICY rls_sms_topup_requests_delete ON public.sms_topup_requests
  FOR DELETE USING (app.is_super_admin() OR school_id = app.current_school_id());
