import test from 'node:test';
import assert from 'node:assert/strict';
import { BMAD_V6_PKG, argvBmadV6, BMAD_V7_PKG, BMAD_V7_REF, argvBmadV7, argvSetupV7, preflightV7 } from '../src/bmad.js';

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

test('v7 fixado em pacote e conteúdo', () => {
  assert.equal(BMAD_V7_PKG, 'bmad-method@7.2.1');
  assert.equal(BMAD_V7_REF, 'v7.2.1');
  assert.deepEqual(argvBmadV7('/p'), ['--yes', 'bmad-method@7.2.1', 'install', '-d', '/p',
    '-m', 'core-tools#v7.2.1,method#v7.2.1', '-t', 'claude-code', '-y', '--no-telemetry']);
});
test('v7 nunca usa flags removidas', () => {
  const a = argvBmadV7('/p').join(' ');
  for (const f of ['--communication-language', '--document-output-language', '--modules', 'core,', 'uninstall']) assert.ok(!a.includes(f), f);
});
test('setup headless', () => {
  const info = { skillBmad: '/p/.claude/skills/bmad', rootSkills: '/p/.claude/skills' };
  assert.deepEqual(argvSetupV7(info, '/p', '/tmp/r.toml'), ['run', '--no-cache', '--no-project', '--no-config', '/p/.claude/skills/bmad/scripts/setup.py',
    '--project-root', '/p', '--skill', '/p/.claude/skills/bmad', '--root', '/p/.claude/skills', '--module-answers', '/tmp/r.toml']);
  assert.ok(!argvSetupV7(info, '/p').includes('--module-answers'));
});
test('preflight', async () => {
  assert.match((await preflightV7({ node: '20.11.0', uv: async () => '0.11.19' })).erro, /Node 22/);
  assert.match((await preflightV7({ node: '24.16.0', uv: async () => null })).erro, /uv/);
  assert.equal((await preflightV7({ node: '24.16.0', uv: async () => '0.11.19' })).erro, null);
});
