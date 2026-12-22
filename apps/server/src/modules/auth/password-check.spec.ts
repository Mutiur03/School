import bcrypt from 'bcrypt';
import { passwordMatches } from './password-check.js';

describe('passwordMatches', () => {
  it('true only for the right password', async () => {
    const hash = await bcrypt.hash('right', 4);
    expect(await passwordMatches('right', hash)).toBe(true);
    expect(await passwordMatches('wrong', hash)).toBe(false);
  });

  it('a missing account or password is false', async () => {
    expect(await passwordMatches('x', undefined)).toBe(false);
    expect(await passwordMatches('x', null)).toBe(false);
    expect(await passwordMatches('x', '')).toBe(false);
  });

  it('a missing account costs about as much as a wrong password', async () => {
    const hash = await bcrypt.hash('right', 10);
    const time = async (h: string | undefined) => {
      const t = process.hrtime.bigint();
      for (let i = 0; i < 5; i++) await passwordMatches('wrong', h);
      return Number(process.hrtime.bigint() - t);
    };
    const ratio = (await time(undefined)) / (await time(hash));
    expect(ratio).toBeGreaterThan(0.3);
    expect(ratio).toBeLessThan(3);
  });
});
