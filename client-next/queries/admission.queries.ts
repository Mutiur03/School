import { api } from '@/lib/backend';
import { classFromLabel } from '@school/shared-schemas';
import { AdmissionData } from '@/types';

const defaultAdmissionData: AdmissionData = {
  preview_url: '',
  download_url: '',
  admission_open: false,
  admission_year: new Date().getFullYear(),
};

export const getAdmissionData = async (): Promise<AdmissionData> => {
  try {
    const response = await api.get<AdmissionData>('/api/admission-settings');
    return response.data ?? defaultAdmissionData;
  } catch {
    return defaultAdmissionData;
  }
};

/** Class numbers the school admits, from the free-text `class_list` ("6, Seven, ৮"). */
export const admissionClasses = (data: Pick<AdmissionData, 'class_list'>): number[] =>
  String(data.class_list ?? '')
    .split(',')
    .map(classFromLabel)
    .filter((c): c is number => c !== null);
