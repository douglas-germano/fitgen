import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const load = (name, modules) => {
  const source = fs.readFileSync(new URL(`../src/lib/${name}.ts`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const exports = {};
  vm.runInNewContext(outputText, { require: (id) => modules[id], exports, JSON, Math, Number, Date, Infinity });
  return exports;
};

function recorder() {
  const store = new Map();
  const outdoor = load('outdoor', {});
  return load('outdoor-recording', {
    './outdoor': outdoor,
    './outdoor-live': { publishOutdoorLive() {}, endOutdoorLive() {} },
    './outdoor-storage': { outdoorStorage: {
      getItemSync: (key) => store.get(key) ?? null,
      setItemSync: (key, value) => store.set(key, value),
      removeItemSync: (key) => store.delete(key),
    } },
  });
}

const start = 1_800_000_000_000;
const draft = (type = 'run') => ({
  id: 'session', owner: 'owner', type, weight: 70, started: start, runningSince: start, activeMs: 0,
  lastFix: null, lastPointAt: null, background: true, route: [], meters: 0,
});

test('a run keeps counting when iOS mixes GPS fixes with 35–65 m Wi-Fi fixes', () => {
  const { writeDraft, recordLocations, readDraft } = recorder();
  writeDraft(draft());
  const accuracies = [35, 65, 40, 48, 65];
  // 3 m/s straight north for two minutes, one fix every 3 s.
  const fixes = Array.from({ length: 40 }, (_, i) => ({
    timestamp: start + i * 3000,
    coords: { latitude: -16.47 + i * 9 / 111_320, longitude: -54.59, accuracy: i === 0 ? 8 : accuracies[i % accuracies.length] },
  }));
  recordLocations(fixes, 'owner');
  const saved = readDraft('owner');
  assert.equal(saved.route.length, 1, 'rough fixes keep the signal alive, so no false GPS gap splits the route');
  assert.ok(saved.meters > 300 && saved.meters < 360, `expected ~351 m, got ${saved.meters}`);
});

test('fixes rougher than 100 m never move the distance', () => {
  const { writeDraft, recordLocations, readDraft } = recorder();
  writeDraft(draft());
  recordLocations(Array.from({ length: 10 }, (_, i) => ({
    timestamp: start + i * 3000,
    coords: { latitude: -16.47 + i * 0.001, longitude: -54.59, accuracy: i === 0 ? 5 : 150 },
  })), 'owner');
  const saved = readDraft('owner');
  assert.equal(saved.meters, 0);
  assert.equal(saved.lastFix, start);
});
