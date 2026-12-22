import { generateKeyPairSync } from 'node:crypto';
import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64');
const KEY = { project_id: 'school-x', client_email: 'push@school-x', private_key: privateKey };
process.env.FCM_SERVICE_ACCOUNT_BASE64 = base64(KEY);
const { FcmClient, parseServiceAccount } = await import('./fcm.client.js');

const MESSAGE = { title: 'T', body: 'B', url: '/student/notices?id=1', tag: 'notice-1' };
const answer = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status });
const UNREGISTERED = { error: { details: [{ errorCode: 'UNREGISTERED' }] } };

let sends: { url: string; init: any }[];
let signIns: any[];
let replies: Response[];

beforeEach(() => {
  sends = [];
  signIns = [];
  replies = [];
  jest.spyOn(global, 'fetch').mockImplementation(async (url: any, init: any) => {
    if (String(url).includes('oauth2')) {
      signIns.push(init);
      return answer(200, { access_token: 'access' });
    }
    sends.push({ url: String(url), init });
    return replies.shift() ?? answer(200);
  });
  jest.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void) => {
    fn();
    return 0;
  }) as any);
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('parseServiceAccount', () => {
  it('needs a readable key with all three fields', () => {
    expect(parseServiceAccount(undefined)).toBeNull();
    expect(parseServiceAccount('not base64 json')).toBeNull();
    expect(parseServiceAccount(base64({ project_id: 'x' }))).toBeNull();
    expect(parseServiceAccount(base64(KEY))).toMatchObject({ project_id: 'school-x' });
  });
});

describe('FcmClient', () => {
  it('signs in once and sends the message to the project', async () => {
    const fcm = new FcmClient();
    expect(await Promise.all([fcm.send('phone-1', MESSAGE), fcm.send('phone-2', MESSAGE)])).toEqual(
      ['sent', 'sent'],
    );
    expect(signIns).toHaveLength(1);
    const claim = jwt.verify(signIns[0].body.get('assertion'), publicKey) as jwt.JwtPayload;
    expect(claim).toMatchObject({
      iss: 'push@school-x',
      aud: 'https://oauth2.googleapis.com/token',
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
    });
    expect(sends[0].url).toBe('https://fcm.googleapis.com/v1/projects/school-x/messages:send');
    expect(sends[0].init.headers.Authorization).toBe('Bearer access');
    expect(JSON.parse(sends[0].init.body).message).toEqual({
      token: 'phone-1',
      notification: { title: 'T', body: 'B' },
      data: { url: '/student/notices?id=1' },
      android: {
        priority: 'HIGH',
        ttl: '86400s',
        notification: { channel_id: 'school', tag: 'notice-1' },
      },
    });
  });

  it('reports a phone without the app as gone, without retrying', async () => {
    replies = [answer(404, UNREGISTERED)];
    expect(await new FcmClient().send('phone-1', MESSAGE)).toBe('gone');
    expect(sends).toHaveLength(1);
  });

  it('keeps the phone when the project itself is wrong', async () => {
    replies = [answer(404, { error: { status: 'NOT_FOUND' } })];
    expect(await new FcmClient().send('phone-1', MESSAGE)).toBe('failed');
  });

  it('retries when Firebase is busy, three times at most', async () => {
    replies = [answer(503), answer(200)];
    expect(await new FcmClient().send('phone-1', MESSAGE)).toBe('sent');
    replies = [answer(503), answer(429), answer(500), answer(200)];
    expect(await new FcmClient().send('phone-1', MESSAGE)).toBe('failed');
    expect(sends).toHaveLength(5);
  });

  it('signs in again when the access token is refused', async () => {
    replies = [answer(401), answer(200)];
    expect(await new FcmClient().send('phone-1', MESSAGE)).toBe('sent');
    expect(signIns).toHaveLength(2);
  });
});
