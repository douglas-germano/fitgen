import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

function load(path, modules, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { require: (id) => modules[id], exports, process, Intl, AbortController, setTimeout, clearTimeout, ...globals });
  return exports;
}

test('every request carries the timezone the phone has at that moment', async () => {
  let zone = 'America/Manaus';
  const sent = [];
  const timezone = load('../src/lib/timezone.ts', { 'expo-localization': { getCalendars: () => [{ timeZone: zone }] } });
  const { api } = load('../src/lib/api.ts', { './timezone': timezone, './storage': {} }, {
    FormData: class {},
    fetch: async (url, options) => {
      sent.push(options.headers['X-Timezone']);
      return { ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({}) };
    },
  });
  await api('/hydration/daily');
  zone = 'Europe/Lisbon';
  await api('/hydration/log', { method: 'POST', body: { amount_ml: 300 } });
  assert.deepEqual(sent, ['America/Manaus', 'Europe/Lisbon']);
});

test('a phone that cannot tell its timezone still makes requests', () => {
  const broken = load('../src/lib/timezone.ts', { 'expo-localization': { getCalendars: () => { throw new Error('native'); } } });
  assert.equal(broken.deviceTimezone(), null);
});

function dayRefresh() {
  const world = { now: new Date(2026, 11, 24, 22, 57), zone: 'America/Manaus', invalidated: 0, timers: [], listener: null };
  class FakeDate extends Date { constructor(...args) { if (args.length) super(...args); else super(world.now); } }
  let cleanup;
  load('../src/hooks/use-local-day.ts', {
    '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: async () => { world.invalidated++; } }) },
    react: { useEffect: (fn) => { cleanup = fn(); } },
    'react-native': { AppState: { addEventListener: (_, fn) => { world.listener = fn; return { remove() { world.listener = null; } }; } } },
    '@/lib/timezone': { deviceTimezone: () => world.zone },
  }, { Date: FakeDate, setTimeout: (fn, ms) => world.timers.push({ fn, ms }), clearTimeout() {} }).useLocalDayRefresh();
  return { world, cleanup: () => cleanup() };
}

test('data is refetched when midnight passes with the app open, on the phone\'s clock', () => {
  const { world, cleanup } = dayRefresh();
  assert.equal(world.timers.at(-1).ms, 63 * 60_000 + 1000);
  world.now = new Date(2026, 11, 24, 23, 4); // midnight in Brasília, still the 24th here
  world.listener('active');
  assert.equal(world.invalidated, 0);
  world.now = new Date(2026, 11, 25, 0, 0, 1);
  world.timers.at(-1).fn();
  assert.equal(world.invalidated, 1);
  cleanup();
  assert.equal(world.listener, null);
});

test('coming back from the background refetches only if the day or the timezone changed', () => {
  const { world } = dayRefresh();
  world.listener('background');
  world.listener('active');
  assert.equal(world.invalidated, 0);
  world.zone = 'America/Sao_Paulo';
  world.listener('active');
  assert.equal(world.invalidated, 1);
  world.now = new Date(2026, 11, 26, 8, 0);
  world.listener('active');
  assert.equal(world.invalidated, 2);
});
