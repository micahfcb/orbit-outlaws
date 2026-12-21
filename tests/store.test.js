// Unit tests run in Node with no packages: node:test and node:assert.
// Test the app's pure logic the same way: keep it in modules that do not touch
// the DOM, and import them here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STORAGE_KEY, createStore } from '../src/store.js';

function fakeStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
  };
}

const blockedStorage = {
  getItem() { throw new Error('blocked'); },
  setItem() { throw new Error('blocked'); },
  removeItem() { throw new Error('blocked'); },
};

test('the storage key is versioned', () => {
  assert.match(STORAGE_KEY, /^[a-z0-9-]+:v\d+$/);
});

test('load fills missing fields from the defaults', () => {
  const storage = fakeStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify({ count: 3 }));
  const store = createStore({ count: 0, sound: true }, { storage });
  assert.deepEqual(store.load(), { count: 3, sound: true });
});

test('load returns fresh defaults for broken data', () => {
  const storage = fakeStorage();
  storage.setItem(STORAGE_KEY, '{not json');
  const defaults = { items: [] };
  const store = createStore(defaults, { storage });
  const state = store.load();
  assert.deepEqual(state, defaults);
  assert.notEqual(state.items, defaults.items);
});

test('blocked storage keeps a session copy', () => {
  const store = createStore({ count: 0 }, { storage: blockedStorage });
  assert.equal(store.save({ count: 2 }), false);
  assert.deepEqual(store.load(), { count: 2 });
});

test('import rejects text that is not a backup', () => {
  const store = createStore({ count: 0 }, { storage: fakeStorage() });
  assert.throws(() => store.importText('[1,2]'), /not a backup/);
  assert.deepEqual(store.importText('{"count":5}'), { count: 5 });
  assert.deepEqual(store.load(), { count: 5 });
});
