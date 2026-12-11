import { MaxMindIpLocator, createIpLocator } from './ip-locator.js';

describe('MaxMindIpLocator', () => {
  it('formats City, Country', () => {
    const l = new MaxMindIpLocator({
      get: () => ({ city: { names: { en: 'Dhaka' } }, country: { names: { en: 'Bangladesh' } } }),
    } as never);
    expect(l.locate('1.2.3.4')).toBe('Dhaka, Bangladesh');
  });
  it('country only, empty, null ip and throwing reader give null-safe results', () => {
    expect(
      new MaxMindIpLocator({
        get: () => ({ country: { names: { en: 'Bangladesh' } } }),
      } as never).locate('1.2.3.4'),
    ).toBe('Bangladesh');
    expect(new MaxMindIpLocator({ get: () => null } as never).locate('1.2.3.4')).toBeNull();
    expect(new MaxMindIpLocator({ get: () => ({}) } as never).locate(null)).toBeNull();
    expect(
      new MaxMindIpLocator({
        get: () => {
          throw new Error('x');
        },
      } as never).locate('bad'),
    ).toBeNull();
  });
  it('createIpLocator without a db file is a noop', async () => {
    expect((await createIpLocator(undefined)).locate('8.8.8.8')).toBeNull();
    expect((await createIpLocator('/nope.mmdb')).locate('8.8.8.8')).toBeNull();
  });
});
