import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSearchUrl, parseSearchParams, planSearchUpdate } from '../src/lib/search-params.ts';

const choices = {
  categories: ['Dinner', 'Tea & coffee'],
  tags: ['cheese', 'crème brûlée', 'salt+pepper'],
};
const empty = { query: '', favorite: false, categories: [], tags: [] };
const parse = (search) => parseSearchParams(new URLSearchParams(search), choices);

test('favorites require an explicit positive value, not just a parameter', () => {
  const negative = [
    '', 'favorite', 'favorite=', 'favorite=0', 'favorite=FALSE', 'favorite=no', 'favorite=typo',
  ];
  for (const search of negative) {
    assert.deepEqual(parse(search), empty, search);
  }
  for (const value of ['true', '1', 'on', 'yes', '+TRUE+']) {
    assert.equal(parse(`favorite=${value}`).favorite, true, value);
  }
  assert.equal(parse('favorite=false&favorite=true').favorite, false);
});

test('repeated filters select only available values, once each, in form order', () => {
  const state = parse(
    '?q=++rice+soup+&q=ignored&category=Tea+%26+coffee&category=Dinner&category=Dinner' +
      '&category=retired&tag=+cheese+&tag=Cheese&tag=&tag=Dinner&tag=cheese',
  );
  assert.deepEqual(state, {
    query: 'rice soup',
    favorite: false,
    categories: ['Dinner', 'Tea & coffee'],
    tags: ['cheese'],
  });
  assert.deepEqual(parse('?q=+++&category=dinner&tag=unknown'), empty);
});

test('search links round-trip literal punctuation, Unicode and multiple filters', () => {
  const state = { query: '50% + #1 & crème', favorite: true, ...choices };
  const link = buildSearchUrl('https://example.test/search/?q=old&tag=stale', state);
  assert.deepEqual(parse(link.search), state);
  assert.deepEqual(link.searchParams.getAll('favorite'), ['true']);
  assert.equal(buildSearchUrl(link.href, parse(link.search)).href, link.href);
});

test('filter-only links omit empty terms, and clearing preserves unrelated parameters and the hash', () => {
  const base = 'https://example.test/search/?ref=a&ref=b#main-content';
  const filtered = buildSearchUrl(base, {
    query: '  ',
    favorite: true,
    categories: ['Dinner', '', 'Dinner'],
    tags: ['cheese', ' cheese '],
  });
  assert.equal(filtered.search, '?ref=a&ref=b&favorite=true&category=Dinner&tag=cheese');
  assert.deepEqual(parse(filtered.search), {
    query: '', favorite: true, categories: ['Dinner'], tags: ['cheese'],
  });
  assert.equal(buildSearchUrl(filtered.href, empty).href, base);
  assert.equal(buildSearchUrl('https://example.test/search/?q=rice&favorite=0', empty).search, '');
});

test('typing preserves the previous search without leaving partial queries in history', () => {
  const initial = 'https://example.test/search/?q=rice';
  const first = planSearchUpdate(initial, { ...empty, query: 's' }, 'typing', false);
  assert.equal(first.method, 'pushState');
  const next = planSearchUpdate(first.url.href, { ...empty, query: 'sou' }, 'typing', first.editing);
  assert.equal(next.method, 'replaceState');

  // Enter before the debounce expires should finish this edit, not push a duplicate.
  const soup = { ...empty, query: 'soup' };
  const submitted = planSearchUpdate(next.url.href, soup, 'submit', next.editing);
  assert.equal(submitted.method, 'replaceState');
  assert.equal(submitted.url.search, '?q=soup');
  assert.equal(submitted.editing, false);
  assert.equal(planSearchUpdate(submitted.url.href, soup, 'submit', true).method, undefined);
});

test('filters and reset create history entries, but restoring Back or Forward never writes one', () => {
  const initial = 'https://example.test/search/?q=rice';
  const favorite = { ...empty, query: 'rice', favorite: true };
  const filtered = planSearchUpdate(initial, favorite, 'change', true);
  assert.equal(filtered.method, 'pushState');
  const reset = planSearchUpdate(filtered.url.href, empty, 'change', filtered.editing);
  assert.equal(reset.method, 'pushState');
  assert.equal(reset.url.search, '');
  const oldLink = new URL('https://example.test/search/?q=+rice+&tag=retired');
  const restored = planSearchUpdate(oldLink.href, parse(oldLink.search), 'restore', true);
  assert.equal(restored.method, undefined);
  assert.equal(restored.editing, false);
});
