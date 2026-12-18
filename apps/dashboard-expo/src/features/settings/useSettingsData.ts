/**
 * Everything the Settings page reads, all from existing endpoints and shared query keys (the
 * same cache entries as Admission settings, SMS, Billing and School codes use), plus the app's
 * own build details for "About this app".
 */
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';
import { useBillingSummary, useSmsSettings } from '@/features/overview/hooks';
import { sessionsApi } from '@/features/sessions/api';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { schoolInfoQuery } from '@/tenant/school-info-query';
import { useTenant } from '@/tenant/TenantProvider';
import { admissionStatus, billingStatus, codesStatus, smsStatus, type LinkedStatus } from './model';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** "Wed 17 Dec, 21:58". */
export function formatStamp(d: Date): string {
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "21:58". */
export const clock = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export interface AppBuild {
  /** "1.4.2 (build 168)", or "1.4.2" on the web. */
  version: string;
  /** "Version 1.4.2 · build 168" on the phone row. */
  short: string;
  /** When the running update was published; null on the web. */
  lastUpdate: string | null;
}

export function useAppBuild(): AppBuild {
  const { currentlyRunning } = Updates.useUpdates();
  const v = Constants.expoConfig?.version ?? '?';
  const code = Platform.OS === 'android' ? Constants.expoConfig?.android?.versionCode : undefined;
  const lastUpdate = !Updates.isEnabled
    ? null
    : currentlyRunning.isEmbeddedLaunch || !currentlyRunning.createdAt
      ? 'Came with the app'
      : formatStamp(currentlyRunning.createdAt);
  return {
    version: code ? `${v} (build ${code})` : v,
    short: code ? `Version ${v} · build ${code}` : `Version ${v}`,
    lastUpdate,
  };
}

export interface LinkedRow {
  id: 'admission' | 'sms' | 'billing' | 'codes';
  title: string;
  status: LinkedStatus;
  href: '/admission/settings' | '/sms' | '/billing' | '/school-codes';
  /** What the row's press does, for screen readers. */
  label: string;
}

export function useSettingsData() {
  const { client, school, admission, sms, schoolCodes } = useApi();
  const { resolution } = useTenant();
  const key = resolution.tenantKey;

  const info = useQuery(schoolInfoQuery(key, school));
  const admissionQ = useQuery({
    queryKey: privateQueryKey(key, 'admission', 'settings'),
    queryFn: ({ signal }) => admission.settings(signal),
  });
  const smsQ = useSmsSettings(true);
  const balanceQ = useQuery({
    queryKey: privateQueryKey(key, 'sms-balance'),
    queryFn: ({ signal }) => sms.balance(signal),
    staleTime: 60_000,
  });
  const billingQ = useBillingSummary();
  const codesQ = useQuery({
    queryKey: privateQueryKey(key, 'school-codes'),
    queryFn: ({ signal }) => schoolCodes.list(signal),
  });

  const sessionsQ = useQuery({
    queryKey: privateQueryKey(key, 'auth-sessions'),
    queryFn: ({ signal }) => sessionsApi(client).list(signal),
  });
  const devices = sessionsQ.data?.length;

  const linked: LinkedRow[] = [
    {
      id: 'admission',
      title: 'Admission',
      status: admissionStatus(admissionQ.data, admissionQ.isPending),
      href: '/admission/settings',
      label: 'Open admission settings',
    },
    {
      id: 'sms',
      title: 'SMS',
      status: smsStatus(smsQ.data, balanceQ.data, smsQ.isPending),
      href: '/sms',
      label: 'Open SMS settings',
    },
    {
      id: 'billing',
      title: 'Subscription',
      status: billingStatus(billingQ.data, billingQ.isPending),
      href: '/billing',
      label: 'Open billing',
    },
    {
      id: 'codes',
      title: 'App sign-in codes',
      status: codesStatus(codesQ.data, codesQ.isPending),
      href: '/school-codes',
      label: 'Manage codes',
    },
  ];

  return {
    info,
    linked,
    sessions: devices === undefined ? '' : `${devices} ${devices === 1 ? 'device' : 'devices'}`,
  };
}
