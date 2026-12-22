import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';

/** Hash of a value nobody knows, at the cost every stored password uses. */
const DUMMY_HASH = bcrypt.hashSync(randomUUID(), 10);

/** The one message for every failed login: it must not say whether the account exists. */
export const LOGIN_FAILED = 'Invalid credentials';

/**
 * Compare a password with a stored hash. A missing account (or one with no password) still pays for
 * a bcrypt compare, so it answers as slowly as a wrong password does.
 */
export async function passwordMatches(password: string, hash: string | null | undefined) {
  const matches = await bcrypt.compare(password, hash || DUMMY_HASH);
  return Boolean(hash) && matches;
}
