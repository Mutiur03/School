import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageEnter, routePath } from './page-enter';

const tabs = ['/student', '/student/notices', '/student/attendance'];

test('routePath turns route names into addresses', () => {
  assert.equal(routePath('/', 'index'), '/');
  assert.equal(routePath('/', 'fees/overview'), '/fees/overview');
  assert.equal(routePath('/student', 'index'), '/student');
  assert.equal(routePath('/student', 'results/index'), '/student/results');
});

test('no animation on the first page or the same page', () => {
  assert.equal(pageEnter(null, '/student', tabs), null);
  assert.equal(pageEnter('/student', '/student', tabs), null);
});

test('tabs slide with the tab bar', () => {
  assert.ok(pageEnter('/student', '/student/attendance', tabs)!.x > 0);
  assert.ok(pageEnter('/student/attendance', '/student/notices', tabs)!.x < 0);
});

test('a page inside another comes from the right, and back from the left', () => {
  assert.ok(pageEnter('/student/results', '/student/results/[exam]', tabs)!.x > 0);
  assert.ok(pageEnter('/student/results/[exam]', '/student/results', tabs)!.x < 0);
});

test('other pages rise, also from the home page', () => {
  for (const [a, b] of [
    ['/student', '/student/profile'],
    ['/', '/fees/overview'],
    ['/staff', '/teachers'],
  ] as const) {
    const enter = pageEnter(a, b, tabs)!;
    assert.equal(enter.x, 0);
    assert.ok(enter.y > 0);
  }
});
