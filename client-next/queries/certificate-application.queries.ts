import { api } from '@/lib/backend';
import type { CertificateApplicationData } from '@school/shared-schemas';

export type ApplicationRecord = {
  id: string;
  status: 'pending' | 'approved';
  data: CertificateApplicationData;
};

export const getApplicationRecord = async (id: string): Promise<ApplicationRecord | null> => {
  const response = await api.get<ApplicationRecord>(`/api/certificate-applications/${id}`, {
    cache: 'no-store',
  });
  return response.data ?? null;
};
