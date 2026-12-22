export {};

process.env.DATABASE_URL = 'postgresql://user:pass@127.0.0.1:5432/school';
process.env.JWT_SECRET = 'test-secret';
process.env.ENCRYPTION_KEY = 'ab'.repeat(32);
process.env.NODE_ENV = 'test';
process.env.R2_ACCOUNT_ID = 'local';
process.env.R2_ACCESS_KEY_ID = 'minioadmin';
process.env.R2_SECRET_ACCESS_KEY = 'minioadmin';
process.env.R2_BUCKET_NAME = 'school-local';
process.env.R2_ENDPOINT = 'http://127.0.0.1:9000';

const { getUploadUrl, resolveR2Endpoint } = await import('./r2.js');

describe('resolveR2Endpoint', () => {
  it('uses R2_ENDPOINT when set', () => {
    expect(resolveR2Endpoint('local', 'http://127.0.0.1:9000')).toBe('http://127.0.0.1:9000');
  });

  it('keeps the Cloudflare host when R2_ENDPOINT is unset', () => {
    expect(resolveR2Endpoint('abc123', undefined)).toBe('https://abc123.r2.cloudflarestorage.com');
  });
});

describe('presigned upload URL', () => {
  const signed = async (...args: Parameters<typeof getUploadUrl>) =>
    new URL(await getUploadUrl(...args)).searchParams.get('X-Amz-SignedHeaders');

  it('signs the type, and the size when given', async () => {
    expect(await signed('a.jpg', 'image/jpeg')).toBe('content-type;host');
    expect(await signed('a.jpg', 'image/jpeg', 1000)).toBe('content-length;content-type;host');
  });

  it('refuses a type a browser would run', async () => {
    await expect(getUploadUrl('a.html', 'text/html')).rejects.toMatchObject({ status: 400 });
  });

  it('targets the MinIO host and path, not Cloudflare R2', async () => {
    const url = new URL(await getUploadUrl('schools/logos/test.png', 'image/png'));
    expect(url.origin).toBe('http://127.0.0.1:9000');
    expect(url.pathname).toBe('/school-local/schools/logos/test.png');
    expect(url.hostname.endsWith('r2.cloudflarestorage.com')).toBe(false);
  });
});
