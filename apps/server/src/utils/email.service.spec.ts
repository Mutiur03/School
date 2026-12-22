import { BrevoClient } from '@getbrevo/brevo';
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import EmailService from './email.service.js';

const fetchMock = jest.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  EmailService.client = new BrevoClient({ apiKey: 'test-key', maxRetries: 0, fetch: fetchMock });
});
afterEach(() => {
  EmailService.client = null;
});

const answer = (status: number, body: object) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const message = {
  from: 'school@example.test',
  to: 'teacher@example.test',
  subject: 'Routine',
  body: 'Attached.',
};

it('sends the message and its attachment to Brevo', async () => {
  fetchMock.mockResolvedValue(answer(201, { messageId: 'm1' }));
  const sent = await EmailService.sendEmailWithAttachment({
    ...message,
    attachment: { filename: 'a.pdf', content: Buffer.from('pdf') },
  });
  expect(sent).toBe(true);

  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toBe('https://api.brevo.com/v3/smtp/email');
  expect(new Headers(init?.headers).get('api-key')).toBe('test-key');
  expect(JSON.parse(String(init?.body))).toEqual({
    sender: { email: 'school@example.test', name: 'School System' },
    to: [{ email: 'teacher@example.test' }],
    subject: 'Routine',
    textContent: 'Attached.',
    attachment: [{ name: 'a.pdf', content: Buffer.from('pdf').toString('base64') }],
  });
});

it('tries once per attempt and reports a refusal', async () => {
  fetchMock.mockImplementation(async () => answer(401, { message: 'Key not found' }));
  expect(await EmailService.sendEmail({ ...message, retries: 1 })).toBe(false);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
