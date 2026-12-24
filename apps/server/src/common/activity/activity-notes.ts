import { AsyncLocalStorage } from 'node:async_hooks';
import type { ActivityChanges } from '@school/shared-schemas';

/** What a service adds to the entry of the request it runs in. */
export interface ActivityNotes {
  detail?: string;
  changes?: ActivityChanges;
}

const store = new AsyncLocalStorage<ActivityNotes>();

export const runWithActivityNotes = <T>(notes: ActivityNotes, fn: () => T): T =>
  store.run(notes, fn);

/**
 * Adds a clearer line or the old and new values to the running request's entry. Does nothing
 * outside a recorded request (queue workers, specs), so services can call it freely.
 */
export const noteActivity = (notes: ActivityNotes) => {
  const current = store.getStore();
  if (current) Object.assign(current, notes);
};
