import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileProblem, passwordChanged } from './account';

const MB = 1024 * 1024;

describe('my profile', () => {
  it('says how big the file is and what fits', () => {
    assert.equal(
      fileProblem('image', { type: 'image/jpeg', size: 3.4 * MB }),
      'That photo is 3.4 MB. Pick one under 2 MB.',
    );
    assert.equal(
      fileProblem('signature', { type: 'image/png', size: MB + 1 }),
      'That signature is 1.1 MB. Pick one under 1 MB.',
    );
    assert.equal(fileProblem('image', { type: 'image/png', size: 2 * MB }), null);
  });
  it('refuses a file that is not an image', () => {
    assert.match(
      fileProblem('image', { type: 'application/pdf', size: 1 }) ?? '',
      /isn’t an image/,
    );
  });
  it('mentions other devices unless this is the only one', () => {
    assert.equal(passwordChanged(1), 'Password changed.');
    assert.match(passwordChanged(3), /still signed in/);
    assert.match(passwordChanged(undefined), /still signed in/);
  });
});
