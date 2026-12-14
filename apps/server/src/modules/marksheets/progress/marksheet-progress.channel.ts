/** Redis channel. The worker publishes one message per finished exam job; the gateway re-reads counts from the DB. */
export const MARKSHEET_PROGRESS_CHANNEL = 'marksheet:progress';

export type MarksheetProgressMessage = { schoolId: number; examId: number };
