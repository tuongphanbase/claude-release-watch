import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cmpVer, isPre, notesFor } from '../scripts/update.mjs';

test('cmpVer so sánh phiên bản theo số, không theo chữ', () => {
  assert.ok(cmpVer('2.1.10', '2.1.9') > 0);
  assert.ok(cmpVer('1.0.0', '1.0.0') === 0);
  assert.ok(cmpVer('0.9', '0.10') < 0);
  const sorted = ['1.10.0', '1.2.0', '1.9.1'].sort(cmpVer);
  assert.deepEqual(sorted, ['1.2.0', '1.9.1', '1.10.0']);
});

test('isPre nhận ra bản thử nghiệm', () => {
  assert.equal(isPre('1.0.0'), false);
  assert.equal(isPre('v1.0.0'), false);
  assert.equal(isPre('1.0.0-beta.1'), true);
  assert.equal(isPre('0.5.0rc1'), true);
});

test('notesFor lấy gạch đầu dòng của đúng phiên bản và làm sạch', () => {
  const md = [
    '# Changelog', '',
    '## 2.1.10', '',
    '- Added [docs link](https://example.com) support (abc1234)',
    '- **Fixed** a <b>crash</b>',
    '* Third', '',
    '## [2.1.9] (2026-12-01)',
    '- Old entry',
  ].join('\n');
  assert.deepEqual(notesFor(md, '2.1.10'), ['Added docs link support', 'Fixed a crash', 'Third']);
  assert.deepEqual(notesFor(md, '2.1.9'), ['Old entry']);
  assert.deepEqual(notesFor(md, '9.9.9'), []);
  assert.equal(notesFor(md, '2.1.10', 2).length, 2);
});

test('notesFor không nhầm 2.1.1 với 2.1.10', () => {
  const md = '## 2.1.10\n- ten\n## 2.1.1\n- one\n';
  assert.deepEqual(notesFor(md, '2.1.1'), ['one']);
});

test('data.json đọc được và có các trường trang web cần', async () => {
  const d = JSON.parse(await readFile(new URL('../data.json', import.meta.url), 'utf8'));
  assert.ok(Array.isArray(d.sources) && d.sources.length > 0);
  assert.ok(!Number.isNaN(Date.parse(d.checked_at)));
  for (const s of d.sources) assert.ok(s.id && s.name, 'mỗi nguồn cần id và name');
});
