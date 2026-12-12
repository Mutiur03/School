import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { navLayoutForWidth } from './nav-layout';

describe('navLayoutForWidth', () => {
  it('uses the drawer and tabs below 768px', () => {
    assert.equal(navLayoutForWidth(390), 'phone');
    assert.equal(navLayoutForWidth(767), 'phone');
  });

  it('uses the icon rail on portrait tablets (768-1023px)', () => {
    assert.equal(navLayoutForWidth(768), 'rail');
    assert.equal(navLayoutForWidth(820), 'rail');
    assert.equal(navLayoutForWidth(1023), 'rail');
  });

  it('uses the full sidebar from 1024px', () => {
    assert.equal(navLayoutForWidth(1024), 'sidebar');
    assert.equal(navLayoutForWidth(1440), 'sidebar');
  });
});
