import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage } from '@/features/admin/errors';
import { openPdf } from '@/lib/files/open-pdf';

/** Open a report PDF, with a busy flag for its button and a toast when it fails. */
export function usePdf() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (load: () => Promise<ArrayBuffer>, name: string) => {
    setBusy(true);
    try {
      const r = await openPdf(load, name);
      if (r !== 'opened') toast.error('This device cannot open the PDF.');
    } catch (e) {
      toast.error(mutationErrorMessage(e, 'Failed to make the PDF'));
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}
