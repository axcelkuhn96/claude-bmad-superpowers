import test from 'node:test';
import assert from 'node:assert/strict';
import { BMAD_V6_PKG, argvBmadV6 } from '../src/bmad.js';

test('v6 sempre fixado em 6.12.4', () => {
  assert.equal(BMAD_V6_PKG, 'bmad-method@6.12.4');
  const a = argvBmadV6('update', '/p');
  assert.deepEqual(a.slice(0, 3), ['--yes', 'bmad-method@6.12.4', 'install']);
  assert.ok(a.includes('--directory') && a.includes('/p'));
  assert.ok(!a.includes('bmad-method'), 'nenhum bmad-method sem versão');
});
test('v6 install leva idioma e módulos; update não', () => {
  assert.ok(argvBmadV6('install', '/p').includes('--communication-language'));
  assert.ok(!argvBmadV6('update', '/p').includes('--modules'));
});
test('uninstall v6 fixado', () => {
  assert.deepEqual(argvBmadV6('uninstall', '/p').slice(0, 3), ['--yes', 'bmad-method@6.12.4', 'uninstall']);
});
