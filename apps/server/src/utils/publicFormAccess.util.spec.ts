import type { NodeRequest as Request } from '@nestjs/platform-node';
import {
  assertFormStatusChangeAllowed,
  assertPendingFormEditAllowed,
} from './publicFormAccess.util.js';

const anonReq = {} as Request;

describe('publicFormAccess', () => {
  it('allows anonymous pending → approved self-confirm', () => {
    expect(() => assertFormStatusChangeAllowed(anonReq, 'pending', 'approved')).not.toThrow();
  });

  it('allows anonymous edit while pending', () => {
    expect(() => assertPendingFormEditAllowed(anonReq, 'pending')).not.toThrow();
  });
});
