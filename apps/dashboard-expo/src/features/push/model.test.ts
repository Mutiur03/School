import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LIST_URL, NO_CHOICE, parseChoice, shouldAsk, tapTarget, toggled, viewOf } from './model';

describe('push choices', () => {
  it('reads what was saved and ignores anything broken', () => {
    assert.deepEqual(parseChoice('{"on":false,"off":["notices"],"notNow":true}'), {
      on: false,
      off: ['notices'],
      notNow: true,
    });
    assert.deepEqual(parseChoice('{"on":"yes","off":[1,"notices"]}'), { off: ['notices'] });
    for (const raw of [null, '', '{', 'null', '3']) assert.deepEqual(parseChoice(raw), NO_CHOICE);
  });

  it('is on without a question where the phone already allows it', () => {
    assert.equal(viewOf('granted', NO_CHOICE), 'on');
    assert.equal(viewOf('granted', { off: [], on: false }), 'off');
    assert.equal(viewOf('ask', { off: [], on: true }), 'off');
    assert.equal(viewOf('blocked', { off: [], on: true }), 'blocked');
  });

  it('asks on Home once', () => {
    assert.equal(shouldAsk('ask', NO_CHOICE), true);
    assert.equal(shouldAsk('ask', { off: [], notNow: true }), false);
    assert.equal(shouldAsk('ask', { off: [], on: false }), false);
    assert.equal(shouldAsk('granted', NO_CHOICE), false);
    assert.equal(shouldAsk('blocked', NO_CHOICE), false);
  });

  it('switches one kind', () => {
    assert.deepEqual(toggled([], 'notices', false), ['notices']);
    assert.deepEqual(toggled(['notices'], 'notices', false), ['notices']);
    assert.deepEqual(toggled(['notices', 'later'], 'notices', true), ['later']);
  });
});

describe('tapTarget', () => {
  it('opens pages of the signed-in role', () => {
    for (const href of [
      '/student/notices?id=12',
      '/student/attendance',
      '/student/results/Half%20Yearly?year=2026',
      `/student/results/${encodeURIComponent('অর্ধবার্ষিক (২০২৬)')}?year=2026`,
    ])
      assert.deepEqual(tapTarget(href, 'student'), { href });
    assert.deepEqual(tapTarget('/teacher/notices?id=12', 'teacher'), {
      href: '/teacher/notices?id=12',
    });
  });

  it('opens the bell’s list for the people who have a bell', () => {
    assert.equal(tapTarget(LIST_URL, 'admin'), 'list');
    assert.equal(tapTarget(LIST_URL, 'teacher'), 'list');
    assert.equal(tapTarget(LIST_URL, 'student'), null);
  });

  it('drops everything else', () => {
    for (const url of [
      '/teacher/notices?id=1',
      '/students/3',
      '/student/../students',
      '//evil.example/student/notices',
      'https://evil.example/student/notices',
      '/student/notices?id=1#x',
      '/student',
      undefined,
      7,
    ])
      assert.equal(tapTarget(url, 'student'), null, String(url));
    assert.equal(tapTarget('/notices?id=1', 'admin'), null);
  });
});
