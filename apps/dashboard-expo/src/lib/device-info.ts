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
