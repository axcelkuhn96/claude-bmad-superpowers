import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { detectarBmad, lerVersaoBmod, temBmadAqui, versaoBmadEm } from '../src/bmad.js';

async function tmp() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'cbs-detect-'));
}
async function escrever(dir, rel, txt = '') {
  const p = path.join(dir, rel);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, txt);
}
const manifestV6 = (v) => `installation:\n  version: ${v}\n  installDate: x\n`;
const bmod = (v) => `[bmod]\nversion = "${v}"\n`;

test('v6: manifest com installation.version', async () => {
  const d = await tmp();
  await escrever(d, '_bmad/_config/manifest.yaml', manifestV6('6.12.4'));
  assert.deepEqual(await detectarBmad(d), { major: 6, versao: '6.12.4' });
  assert.equal(await versaoBmadEm(d), '6.12.4');
});
test('v7 sem setup', async () => {
  const d = await tmp();
  await escrever(d, '.claude/skills/bmad/SKILL.md', 'x');
  await escrever(d, '.claude/skills/bmod-method/bmod.toml', bmod('7.2.1'));
  const r = await detectarBmad(d);
  assert.equal(r.major, 7);
  assert.equal(r.versao, '7.2.1');
  assert.equal(r.setupFeito, false);
  assert.equal(r.legadoV6, false);
  assert.equal(r.skillBmad, path.join(d, '.claude/skills/bmad'));
  assert.equal(r.rootSkills, path.join(d, '.claude/skills'));
  assert.equal(await versaoBmadEm(d), '7.2.1');
});
test('v7 com setup', async () => {
  const d = await tmp();
  await escrever(d, '.claude/skills/bmad/SKILL.md', 'x');
  await escrever(d, '.claude/skills/bmod-method/bmod.toml', bmod('7.2.1'));
  await escrever(d, '_bmad/scripts/render_skill.py', '');
  assert.equal((await detectarBmad(d)).setupFeito, true);
});
test('misto: manifest v6 + skill bmad => v7 com legadoV6', async () => {
  const d = await tmp();
  await escrever(d, '_bmad/_config/manifest.yaml', manifestV6('6.12.4'));
  await escrever(d, '.claude/skills/bmad/SKILL.md', 'x');
  const r = await detectarBmad(d);
  assert.equal(r.major, 7);
  assert.equal(r.legadoV6, true);
});
test('.agents/skills/bmad também conta', async () => {
  const d = await tmp();
  await escrever(d, '.agents/skills/bmad/SKILL.md', 'x');
  await escrever(d, '.agents/skills/bmod-method/bmod.toml', bmod('7.2.1'));
  const r = await detectarBmad(d);
  assert.equal(r.major, 7);
  assert.equal(r.rootSkills, path.join(d, '.agents/skills'));
  assert.equal(r.versao, '7.2.1');
});
test('_bmad sem marcador => major null; vazio => null', async () => {
  const d = await tmp();
  await fs.mkdir(path.join(d, '_bmad'));
  assert.deepEqual(await detectarBmad(d), { major: null });
  assert.equal(await detectarBmad(await tmp()), null);
});
test('temBmadAqui: v7 sem _bmad devolve a pasta da skill', async () => {
  const d = await tmp();
  await escrever(d, '.claude/skills/bmad/SKILL.md', 'x');
  assert.ok(await temBmadAqui(d));
  assert.equal(await temBmadAqui(await tmp()), null);
});
test('lerVersaoBmod', async () => {
  const d = await tmp();
  await escrever(d, 'b.toml', '# c\n[bmod]\nname = "x"\nversion = "7.2.1"\n');
  assert.equal(await lerVersaoBmod(path.join(d, 'b.toml')), '7.2.1');
  assert.equal(await lerVersaoBmod(path.join(d, 'nao.toml')), null);
});
