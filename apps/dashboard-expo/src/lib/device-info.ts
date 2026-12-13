/**
 * What a native app can say about its device without extra packages, sent as headers on every
 * request. The HTTP user agent of a React Native app ("okhttp/…", "…CFNetwork/…") carries no
 * device information, so without these the server cannot tell which device a session is.
 */
export interface PlatformLike {
  OS: string;
  Version: string | number;
  constants?: Record<string, unknown> | null;
}

const clean = (value: unknown, max: number) =>
  typeof value === 'string'
    ? value
        .replace(/[^\x20-\x7e]/g, '')
        .trim()
        .slice(0, max)
    : '';

/** Pass React Native's `Platform`. Empty on web (the browser's own user agent is used there). */
export function nativeDeviceHeaders(platform: PlatformLike): Record<string, string> {
  const c = platform.constants ?? {};
  let name = '';
  let os = '';
  let type: 'mobile' | 'tablet' = 'mobile';

  if (platform.OS === 'android') {
    const brand = clean(c.Brand ?? c.Manufacturer, 30);
    const model = clean(c.Model, 50);
    name = model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brand} ${model}`;
    name = name.trim();
    os = `Android ${clean(c.Release, 20) || clean(String(platform.Version), 20)}`.trim();
  } else if (platform.OS === 'ios') {
    const pad = c.interfaceIdiom === 'pad';
    name = pad ? 'iPad' : 'iPhone';
    type = pad ? 'tablet' : 'mobile';
    os = `iOS ${clean(c.osVersion, 20) || clean(String(platform.Version), 20)}`.trim();
  } else {
    return {};
  }

  return {
    ...(name ? { 'X-Device-Name': name } : {}),
    ...(os ? { 'X-Device-Os': os } : {}),
    'X-Device-Type': type,
  };
}

/** What expo-updates knows about the running build (pass `Updates`). */
export interface UpdatesLike {
  channel?: string | null;
  runtimeVersion?: string | null;
  updateId?: string | null;
}

const SAFE_ID = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * The native app's build, for the platform App usage page: which channel and runtime it runs
 * and which over-the-air update is on top. Values the server can't use are left out.
 */
export function appBuildHeaders(u: UpdatesLike): Record<string, string> {
  const ok = (v: string | null | undefined, max: number) =>
    v && v.length <= max && SAFE_ID.test(v) ? v : '';
  const channel = ok(u.channel, 32);
  const runtime = ok(u.runtimeVersion, 128);
  const update = ok(u.updateId, 64);
  return {
    ...(channel ? { 'X-App-Channel': channel } : {}),
    ...(runtime ? { 'X-App-Runtime': runtime } : {}),
    ...(update ? { 'X-App-Update': update } : {}),
  };
}

interface UserAgentDataLike {
  platform?: string;
  mobile?: boolean;
  getHighEntropyValues?: (hints: string[]) => Promise<{ platformVersion?: string; model?: string }>;
}

/**
 * Web (Chromium only): the user agent still says "Windows NT 10.0" on Windows 11 and freezes the
 * macOS version, so ask for the real platform version and, on Android, the device model. Firefox
 * and Safari have no `userAgentData`; they send nothing and the server uses the user agent alone.
 */
export async function webDeviceHeaders(
  nav: { userAgentData?: UserAgentDataLike } | undefined = globalThis.navigator as
    { userAgentData?: UserAgentDataLike } | undefined,
): Promise<Record<string, string>> {
  const uad = nav?.userAgentData;
  if (!uad?.getHighEntropyValues) return {};
  try {
    const { platformVersion = '', model = '' } = await uad.getHighEntropyValues([
      'platformVersion',
      'model',
    ]);
    const parts = platformVersion.split('.').map((n) => Number.parseInt(n, 10));
    const [major = 0, minor = 0] = parts;
    let os = '';
    // Microsoft: platformVersion 13+ is Windows 11, 1–12 is Windows 10.
    if (uad.platform === 'Windows' && major > 0) os = major >= 13 ? 'Windows 11' : 'Windows 10';
    else if (uad.platform === 'macOS' && major > 0) os = `macOS ${major}.${minor}`;
    else if (uad.platform === 'Android' && major > 0) os = `Android ${major}`;
    const name = clean(model, 50);
    return { ...(os ? { 'X-Device-Os': os } : {}), ...(name ? { 'X-Device-Name': name } : {}) };
  } catch {
    return {};
  }
}

let webHeaders: Promise<Record<string, string>> | null = null;
/** Same answer for the whole page life, so ask the browser once. */
export const cachedWebDeviceHeaders = () => (webHeaders ??= webDeviceHeaders());
