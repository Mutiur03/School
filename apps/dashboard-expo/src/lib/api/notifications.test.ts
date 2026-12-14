import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseNotifications } from './notifications';

describe('parseNotifications', () => {
  it('maps a bundle row and the unread count, from REST or a live frame', () => {
    const row = {
      id: 4,
      type: 'marksheet_bundle',
      status: 'ready',
      exam_id: 12,
      exam_name: 'Final',
      year: 2026,
      class: 6,
      section: 'A',
      error: null,
      read_at: null,
      created_at: '2026-12-14T10:00:00.000Z',
    };
    const live = parseNotifications({ topic: 'notifications', items: [row], unread: 1 });
    assert.deepEqual(live, {
      items: [
        {
          id: 4,
          type: 'marksheet_bundle',
          status: 'ready',
          examId: 12,
          examName: 'Final',
          year: 2026,
          cls: 6,
          section: 'A',
          error: null,
          readAt: null,
          createdAt: '2026-12-14T10:00:00.000Z',
        },
      ],
      unread: 1,
    });
  });

  it('treats an unknown status as pending and tolerates a missing body', () => {
    assert.deepEqual(
      parseNotifications({ items: [{ id: 1, status: 'weird' }] }).items[0]?.status,
      'pending',
    );
    assert.deepEqual(parseNotifications(undefined), { items: [], unread: 0 });
  });
});
