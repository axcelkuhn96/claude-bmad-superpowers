import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspectConfiguration } from './provider.mjs';
import { readLocalTrust, sameTrustTuple, trustTuple } from './trust.mjs';
import { readQdrantSecret } from './qdrant-key.mjs';
import { registerOwner, configureExtractor, localDevice, readOwner, readExtractor,
  readAutoPublish, enableAutoPublish, disableAutoPublish,
  configureExtractionSchedule } from './policy.mjs';
import { authorizeCurrentDestination } from './setup.mjs';
import { indexTextProject } from './provision.mjs';
import { createOutbox } from './outbox.mjs';
import { administrativeSession, assertWriter } from './authority.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const help = `Uso: cbs memoria <ação> [opções]
Ações: avaliar, status, check, indexar-texto, exportar, historico, provision, activate, launch, review-correct, deactivate,
       enroll, owner-register, extractor-select, extractor-schedule,
       auto-publish-enable, auto-publish-disable,
       writer-device, writer-bootstrap,
       writer-transfer-start, writer-transfer-complete, help
Use --project /caminho/git nas ações de projeto. O cadastro pessoal e a seleção
do extrator exigem declaração local explícita; publicação automática exige opt-in local
por projeto e owner; cada dispositivo usa sua credencial Qdrant autorizada.
Activate aceita --allow-tracked-native para configuração nativa versionada autorizada.
No Windows: cbs memoria enroll --tool claude|codex|python --executable caminho.exe --sha256 hash.
Avaliar é offline: cbs memoria avaliar --outputs arquivo.json [--corpus arquivo.json] [--split dev|holdout|all].
No automático por conversa, --max-calls vale por sessão/dia UTC; o histórico de chamadas é preservado.
`;
async function probeOutbox(stateDir) {
  if (!await fs.stat(path.join(stateDir, 'outbox')).then(() => true, () => false)) return null;
  try { await createOutbox(stateDir).cursor('claude', 'cbs-status-probe'); return null; }
  catch (error) { return error?.message ?? String(error); }
}
const value = (args, flag) => args.includes(flag) ? args[args.indexOf(flag) + 1] : null;
// Same rule as policy.mjs, checked before asking: an invalid owner used to fail only after
// the operator had typed the project ID.
const ownerFormat = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{7,127}$/.test(id);
const readSecret = readQdrantSecret;

async function askConfirmation(message, expected) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return false;
  const io = readline.createInterface({ input: process.stdin, output: process.stdout });
  try { return (await io.question(message)).trim() === expected; }
  finally { io.close(); }
}

async function subprocess(script, args) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(here, script), ...args],
      { stdio: 'inherit', env: process.env });
    child.once('error', () => resolve(1));
    child.once('exit', code => resolve(code ?? 1));
  });
}

export async function main(args = []) {
  const [action, ...rest] = args;
  if (!action || action === 'help' || action === '--help') { process.stdout.write(help); return 0; }
  if (['writer-bootstrap', 'writer-transfer-start', 'writer-transfer-complete'].includes(action)) {
    process.stdout.write('blocked: writer_designation_obsolete\n');
    return 1;
  }
  if (action === 'avaliar') {
    const { evaluateCli } = await import('./evaluation-cli.mjs');
    return evaluateCli(rest);
  }
  if (action === 'hook') {
    const [operation, encoded] = rest;
    if ((operation === 'start' && rest.length === 1) ||
        (operation === 'search' && rest.length === 2 && /^[A-Za-z0-9_-]{2,5462}$/.test(encoded))) {
      process.stdout.write('typed_trigger_only\n');
      return 0;
    }
    return 2;
  }
  if (action === 'enroll') {
    const [tool, executable, sha256] = ['--tool', '--executable', '--sha256'].map(flag => value(rest, flag));
    if (rest.length !== 6 || !tool || !executable || !sha256) { process.stderr.write(help); return 2; }
    if (process.platform !== 'win32') { process.stdout.write('blocked: windows_only\n'); return 1; }
    try {
      const { enrollWindowsTool } = await import('./windows-enrollment.mjs');
      const record = await enrollWindowsTool({ name: tool, executable, sha256,
        productRoot: path.resolve(here, '..', '..') });
      process.stdout.write(`enrolled: ${record.name} ${record.sha256}\n`);
      return 0;
    } catch (error) {
      process.stdout.write(`blocked: ${error.message}\n`);
      return 1;
    }
  }
  const project = value(rest, '--project');
  if (!project || project.startsWith('--')) { process.stderr.write(help); return 2; }
  if (action === 'exportar' || action === 'historico') {
    const target = value(rest, action === 'exportar' ? '--output' : '--snapshot');
    const id = value(rest, '--id');
    const cli = value(rest, '--cli');
    const profile = value(rest, '--profile');
    const allowed = action === 'exportar' ? ['--project', '--output', '--cli', '--profile']
      : ['--project', '--snapshot', '--id', '--cli', '--profile'];
    if (!path.isAbsolute(project) || !target || !path.isAbsolute(target) ||
        action === 'historico' && !id || cli && !['claude', 'codex'].includes(cli) ||
        profile && (!cli || !path.isAbsolute(profile)) ||
        rest.length % 2 || rest.some((arg, index) => index % 2 === 0 && !allowed.includes(arg))) return 2;
    try {
      const { exportProject, historyProject } = await import('./export.mjs');
      const options = { cli, profile };
      const result = action === 'exportar' ? await exportProject(project, target, options)
        : await historyProject(project, target, id, options);
      process.stdout.write(JSON.stringify(result) + '\n');
      return 0;
    } catch (error) {
      process.stdout.write(`blocked: ${error.code ?? 'export_failed'}\n`);
      return 1;
    }
  }
  if (action === 'indexar-texto') {
    if (rest.length !== 2 || rest[0] !== '--project' || !path.isAbsolute(project)) return 2;
    const result = await indexTextProject(project);
    process.stdout.write(`${result.kind}: ${result.reason ?? result.field ?? 'data'}\n`);
    return ['indexed', 'existing'].includes(result.kind) ? 0 : 1;
  }
  if (['provision', 'activate', 'launch', 'review-correct', 'deactivate'].includes(action)) {
    if (['activate', 'launch'].includes(action) && /[/\\]_npx[/\\]/.test(here)) {
      process.stderr.write('blocked: durable_package_install_required\n'); return 1;
    }
    if (action === 'launch' && process.platform !== 'win32') {
      process.stdout.write('blocked: local_native_gate_failed\n'); return 1;
    }
    if (action === 'provision') return subprocess('provision.mjs', rest);
    if (action === 'activate') return subprocess('activate.mjs', rest);
    if (action === 'deactivate') return subprocess('deactivate.mjs', rest);
    if (action === 'launch') {
      const cli = value(rest, '--cli');
      if (!['claude', 'codex'].includes(cli)) return 2;
      const extra = rest.indexOf('--');
      return subprocess('launch.mjs', [cli, project, ...(extra >= 0 ? rest.slice(extra + 1) : [])]);
    }
    const cli = value(rest, '--cli');
    const session = value(rest, '--session');
    const checkpoint = value(rest, '--checkpoint');
    const candidate = value(rest, '--candidate');
    if (!['claude', 'codex'].includes(cli) || !session || !checkpoint || !candidate) return 2;
    return subprocess('review.mjs', [cli, project, session, checkpoint, candidate]);
  }
  const resolution = await inspectConfiguration(project);
  if (resolution.provider !== 'mem0') {
    process.stdout.write(`blocked: ${resolution.reason ?? 'not_mem0'}\n`); return 1;
  }
  if (action === 'status' || action === 'check') {
    const trust = await readLocalTrust(resolution.stateDir);
    const expected = trustTuple(resolution);
    const trusted = sameTrustTuple(expected, trust);
    const owner = await readOwner(resolution, value(rest, '--cli'),
      value(rest, '--profile'));
    const extractor = await readExtractor(resolution);
    const autoPublishConsent = await readAutoPublish(resolution);
    const outboxError = await probeOutbox(resolution.stateDir);
    process.stdout.write(JSON.stringify({ projectId: resolution.projectId,
      collection: resolution.destination.collection, trusted,
      owner: owner?.ownerId ?? autoPublishConsent?.ownerId ?? null,
      extractor: extractor?.route ?? null,
      maxCallsPerSession: extractor?.maxCallsPerSession ?? null,
      extractionMode: extractor?.mode ?? (extractor?.route ? 'prompt' : null),
      conversationTurns: extractor?.conversationTurns ?? null,
      autoPublish: trusted && autoPublishConsent !== null,
      outbox: outboxError ? 'failed' : 'ok', ...(outboxError ? { outboxError } : {}),
      release: process.platform === 'linux' ? 'linux_experimental'
        : process.platform === 'win32' ? 'windows_experimental' : 'blocked' }) + '\n');
    if (outboxError) process.stderr.write(`blocked: outbox_failed: ${outboxError}\n`);
    return outboxError ? 1 : 0;
  }
  if (action === 'writer-device') {
    const device = await localDevice(resolution.stateDir);
    process.stdout.write(`${device.kind}: ${device.deviceId ?? device.reason}\n`);
    return device.kind === 'device' ? 0 : 1;
  }
  if (action === 'owner-register') {
    const ownerId = value(rest, '--owner');
    const cli = value(rest, '--cli');
    const profile = value(rest, '--profile');
    if (!ownerFormat(ownerId)) { process.stdout.write('blocked: owner_id_invalid\n'); return 1; }
    if (!await askConfirmation(
      `Declare que mensagens humanas nativas das novas sessões deste perfil pertencem a ${ownerId}. Digite ${resolution.projectId}: `,
      resolution.projectId)) return 1;
    const result = await registerOwner(resolution, cli, profile, ownerId, true);
    process.stdout.write(`${result.kind}: ${result.reason ?? result.ownerId}\n`);
    return result.kind === 'registered' ? 0 : 1;
  }
  if (action === 'extractor-select') {
    const route = value(rest, '--route');
    if (route === 'sol') { process.stdout.write('blocked: sol_tool_isolation_unproved\n'); return 1; }
    if (!['sonnet', 'haiku'].includes(route) || !await askConfirmation(
      `${route} cobra até 100 chamadas automáticas por sessão, cinco candidatos/checkpoint; publicação automática off. Digite ${resolution.projectId}: `,
      resolution.projectId)) return 1;
    const result = await configureExtractor(resolution, { route,
      profile: value(rest, '--profile'), executable: value(rest, '--executable') });
    process.stdout.write(`${result.kind}: ${result.reason ?? result.cost}\n`);
    return result.kind === 'selected' ? 0 : 1;
  }
  if (action === 'extractor-schedule') {
    const calls = value(rest, '--max-calls');
    const turns = value(rest, '--turns');
    const mode = value(rest, '--mode');
    const result = await configureExtractionSchedule(resolution, {
      maxCallsPerSession: /^(?:[1-9]\d{0,3})$/.test(calls ?? '') ? Number(calls) : NaN,
      mode, conversationTurns: /^(?:[1-9]\d{0,2})$/.test(turns ?? '') ? Number(turns) : NaN });
    process.stdout.write(`${result.kind}: ${result.reason ?? `${result.mode} every ${result.conversationTurns} turns; ${result.maxCallsPerSession} calls/session (daily UTC in automatic conversation mode)`}\n`);
    return result.kind === 'configured' ? 0 : 1;
  }
  if (action === 'auto-publish-disable') {
    const result = await disableAutoPublish(resolution);
    process.stdout.write(`${result.kind}: ${result.reason ?? resolution.projectId}\n`);
    return result.kind === 'disabled' ? 0 : 1;
  }
  if (action === 'auto-publish-enable') {
    const ownerId = value(rest, '--owner');
    const cli = value(rest, '--cli');
    const profile = value(rest, '--profile');
    if (!ownerFormat(ownerId)) { process.stdout.write('blocked: owner_id_invalid\n'); return 1; }
    if (!['claude', 'codex'].includes(cli) ||
        !await askConfirmation(`Ativar publicação automática no projeto ${resolution.projectId}, ` +
          `Qdrant ${resolution.destination.url}/${resolution.destination.collection}, ` +
          `owner ${ownerId}, após validação Haiku e autorização Qdrant. Digite ${resolution.projectId}: `,
        resolution.projectId)) return 1;
    const admin = await administrativeSession(project);
    if (admin.kind !== 'session') {
      process.stdout.write(`${admin.kind}: ${admin.reason}\n`); return 1;
    }
    const auth = await authorizeCurrentDestination(project, admin.sessionId, readSecret);
    if (auth.kind !== 'authorized') {
      process.stdout.write(`${auth.kind}: ${auth.reason}\n`); return 1;
    }
    const writer = await assertWriter(resolution, auth);
    if (writer.kind !== 'writer') {
      process.stdout.write(`${writer.kind}: ${writer.reason}\n`); return 1;
    }
    const result = await enableAutoPublish(resolution, { ownerId, cli, profile });
    process.stdout.write(`${result.kind}: ${result.reason ?? result.consentHash}\n`);
    return result.kind === 'enabled' ? 0 : 1;
  }
  process.stderr.write(help);
  return 2;
}
