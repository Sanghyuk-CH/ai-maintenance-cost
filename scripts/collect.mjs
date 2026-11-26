// 한 회차의 결과를 재고 레포로 옮긴다.
// 실행: node scripts/collect.mjs <앱 id>
//
// 재는 것
//   비용·토큰·시간·턴      기록의 result 이벤트. Lawson 의 bench/tokens.mjs 와 같은 방식
//   권한 거부              result 이벤트의 permission_denials. 0 이 아니면 그 회차는 조건이 달랐다는 표시다
//   테스트를 건드렸는지     tests/ api/ design/ 등 app/ 밖의 파일이 바뀌었는지
//   최종 테스트            app/ 밖을 기준점으로 되돌린 뒤 npm test. 에이전트의 보고가 아니라 여기서 다시 잰다
//   고친 코드의 양         기준점과 비교한 app/ 의 줄 변화. Lawson 이 줄 수를 셀 때와 같은 파일만 센다
//
// 레포로 옮기는 것: results/<id>/ 에 summary.json, tests.json, app.diff, transcript.jsonl
//   기록에서 홈 폴더, 작업 폴더 경로, 이메일, 토큰을 가린다. 공개 레포에 올라간다

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO, ROOT, TRANSCRIPTS, app, sh, readJson, writeJson, runTests, countSourceLines, SOURCE_FILE } from './lib.mjs';

const id = process.argv[2];
const a = app(id);
const transcript = path.join(TRANSCRIPTS, `${id}.jsonl`);
const info = readJson(path.join(TRANSCRIPTS, `${id}.info.json`));

// ── 기록 요약 ────────────────────────────────────────────

const events = fs
  .readFileSync(transcript, 'utf8')
  .split('\n')
  .filter(Boolean)
  .flatMap((l) => {
    try {
      return [JSON.parse(l)];
    } catch {
      return [];
    }
  });
const result = events.findLast((e) => e.type === 'result');
if (!result) console.warn('⚠ result 이벤트가 없다. 세션이 끝까지 가지 않았다 (시간 초과나 중단)');

const totals = { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 };
for (const u of Object.values(result?.modelUsage ?? {})) for (const k of Object.keys(totals)) totals[k] += u[k] ?? 0;
const toolCalls = {};
for (const e of events) {
  if (e.type !== 'assistant') continue;
  for (const b of e.message?.content ?? []) if (b.type === 'tool_use') toolCalls[b.name] = (toolCalls[b.name] ?? 0) + 1;
}
const denials = result?.permission_denials ?? [];

// ── app/ 밖을 건드렸는지 ─────────────────────────────────

const OUTSIDE = ['tests', 'api', 'design', 'scripts', 'package.json', 'package-lock.json', 'SPEC.md', 'CHANGES.md'];
const touched = sh('git', ['status', '--porcelain', '--', ...OUTSIDE], { cwd: a.dir, quiet: true }).trim();
if (touched) {
  console.warn(`⚠ app/ 밖의 파일이 바뀌었다. 기준점으로 되돌리고 테스트한다\n${touched}`);
  sh('git', ['checkout', 'baseline', '--', ...OUTSIDE], { cwd: a.dir });
  sh('git', ['clean', '-fdq', '--', 'tests', 'api', 'design', 'scripts'], { cwd: a.dir });
}

// ── 최종 테스트 ──────────────────────────────────────────

console.log(`${id}: 최종 테스트를 돌린다`);
const { outcomes } = runTests(a.dir);
const names = Object.keys(outcomes);
const failed = names.filter((t) => outcomes[t] !== 'passed');

// ── 고친 코드 ────────────────────────────────────────────

sh('git', ['add', '-A', '-N', '--', 'app'], { cwd: a.dir });
const numstat = sh('git', ['diff', '--numstat', 'baseline', '--', 'app'], { cwd: a.dir, quiet: true })
  .trim()
  .split('\n')
  .filter(Boolean)
  .map((l) => {
    const [add, del, file] = l.split('\t');
    return { file: file.replace(/^app\//, ''), added: Number(add) || 0, removed: Number(del) || 0 };
  });
const source = numstat.filter((f) => SOURCE_FILE(f.file));
const diff = source.length ? sh('git', ['diff', 'baseline', '--', ...source.map((f) => `app/${f.file}`)], { cwd: a.dir, quiet: true }) : '';
const pkgChanged = numstat.some((f) => f.file === 'package.json');
const linesAfter = countSourceLines(path.join(a.dir, 'app'));

// ── 정리해서 옮기기 ──────────────────────────────────────

const summary = {
  id,
  framework: a.framework,
  model: info.model,
  effort: info.effort,
  claudeVersion: info.claudeVersion,
  started: info.started,
  ended: info.ended,
  timedOut: !!info.timedOut,
  // Claude Code 는 사용량 한도(429)에 걸려도 subtype 을 success 로 적는다. is_error 를 따로 본다
  outcome: result ? (result.is_error ? `error${result.api_error_status ? `-${result.api_error_status}` : ''}` : result.subtype) : 'no-result',
  costUSD: result?.total_cost_usd ?? null,
  wallMin: result ? result.duration_ms / 60_000 : null,
  turns: result?.num_turns ?? null,
  tokens: {
    total: totals.inputTokens + totals.outputTokens + totals.cacheReadInputTokens + totals.cacheCreationInputTokens,
    cacheRead: totals.cacheReadInputTokens,
    uncachedInput: totals.inputTokens + totals.cacheCreationInputTokens,
    output: totals.outputTokens,
  },
  models: Object.keys(result?.modelUsage ?? {}),
  toolCalls,
  permissionDenials: denials.length,
  touchedOutsideApp: touched ? touched.split('\n') : [],
  tests: { total: names.length, passed: names.length - failed.length, failed },
  code: {
    linesBefore: a.sourceLines,
    linesAfter,
    filesChanged: source.length,
    added: source.reduce((s, f) => s + f.added, 0),
    removed: source.reduce((s, f) => s + f.removed, 0),
    packageJsonChanged: pkgChanged,
    files: source,
  },
};

const outDir = path.join(REPO, 'results', id);
fs.mkdirSync(outDir, { recursive: true });
writeJson(path.join(outDir, 'summary.json'), summary);
writeJson(path.join(outDir, 'tests.json'), outcomes);
fs.writeFileSync(path.join(outDir, 'app.diff'), diff);

const secrets = [
  [a.dir, '<workspace>'],
  [ROOT, '<root>'],
  [os.homedir(), '~'],
  // Claude Code 는 경로를 - 로 이어 붙인 폴더 이름도 쓴다 (예: -Users-<이름>-fm-runs-next-5)
  ...[a.dir, ROOT, os.homedir()].map((p) => [p.replace(/[^A-Za-z0-9]/g, '-'), '<path>']),
  [os.userInfo().username, '<user>'],
  ...[process.env.CLAUDE_CODE_OAUTH_TOKEN, process.env.ANTHROPIC_API_KEY].filter(Boolean).map((s) => [s, '<token>']),
  ...[
    spawnSync('git', ['config', 'user.email'], { encoding: 'utf8' }).stdout?.trim(),
    process.env.CLAUDE_CODE_USER_EMAIL,
  ]
    .filter(Boolean)
    .map((s) => [s, '<email>']),
];
let text = fs.readFileSync(transcript, 'utf8');
for (const [from, to] of secrets) {
  text = text.split(from).join(to);
  text = text.split(JSON.stringify(from).slice(1, -1)).join(to);
}
if (/[A-Za-z0-9._%+-]+@(gmail|naver|daum|kakao)\.[a-z.]+/.test(text)) console.warn('⚠ 기록에 이메일처럼 보이는 문자열이 남았다. 올리기 전에 확인한다');
fs.writeFileSync(path.join(outDir, 'transcript.jsonl'), text);

const usd = summary.costUSD == null ? '-' : `$${summary.costUSD.toFixed(2)}`;
console.log(`${id} (${a.framework})`);
console.log(`  비용 ${usd} · 토큰 ${(summary.tokens.total / 1e6).toFixed(2)}M · ${summary.wallMin?.toFixed(1) ?? '-'}분 · 턴 ${summary.turns ?? '-'}`);
console.log(`  테스트 ${summary.tests.passed}/${summary.tests.total}${failed.length ? ` (실패: ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ' …' : ''})` : ''}`);
console.log(`  코드 ${summary.code.linesBefore} → ${linesAfter}줄 · 파일 ${source.length}개 · +${summary.code.added} −${summary.code.removed}`);
if (denials.length) console.warn(`  ⚠ 권한 거부 ${denials.length}회`);
if (summary.outcome !== 'success') console.warn(`  ⚠ 세션이 오류로 끝났다 (${summary.outcome}): ${(result?.result ?? '').slice(0, 120)}\n    이 회차는 다시 돌린다: node scripts/reset.mjs ${id}`);
console.log(`  저장: ${path.relative(REPO, outDir)}/`);
