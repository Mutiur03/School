import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseProfile } from '@/lib/api/student-portal';
import { detailRows, passwordChanged, passwordReady } from './model';

describe('student profile', () => {
  it('lists the office’s details and what is missing', () => {
    const rows = new Map(
      detailRows(
        parseProfile({
          id: 1,
          name: 'Tanvir',
          dob: '2013-03-14T00:00:00.000Z',
          religion: 'Islam',
          village: 'Lalbagh',
          district: 'Dhaka',
        }),
      ),
    );
    assert.equal(rows.get('Date of birth'), '14 March 2013');
    assert.equal(rows.get('Address'), 'Lalbagh, Dhaka');
    assert.equal(rows.get('Mother’s phone'), null);
  });

  it('needs the current password, 8 characters and the same one twice', () => {
    const f = { currentPassword: 'old', newPassword: 'shapla27', confirmPassword: 'shapla27' };
    assert.equal(passwordReady(f), true);
    assert.equal(passwordReady({ ...f, currentPassword: '' }), false);
    assert.equal(passwordReady({ ...f, newPassword: 'short', confirmPassword: 'short' }), false);
    assert.equal(passwordReady({ ...f, confirmPassword: 'shapla2' }), false);
  });

  it('mentions other devices only when there may be some', () => {
    assert.equal(passwordChanged(1), 'Password changed.');
    assert.match(passwordChanged(3), /Other devices/);
  });
});
