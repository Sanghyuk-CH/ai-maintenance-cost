// 스크립트들이 같이 쓰는 경로와 도우미.
//
// 실험 폴더(ROOT)는 이 레포 밖이다. 기본값은 ~/fm-runs, FM_ROOT 로 바꾼다.
//   ROOT/_src/bench        Lawson 벤치마크 (pins.json 의 커밋)
//   ROOT/_src/results      Lawson 결과. 에이전트가 만든 앱 60개가 여기 있다
//   ROOT/_src/bench/template/data   PokeAPI 데이터 1.7GB. 작업 폴더들이 링크로 같이 쓴다
//   ROOT/_claude           Claude Code 설정 폴더. 비워 둔다. 네 CLAUDE.md, 스킬, MCP, 메모리가 섞이지 않게
//   ROOT/_transcripts      세션 기록. 작업 폴더 밖에 둬서 에이전트가 읽지 못한다
//   ROOT/<앱 id>           작업 폴더. 회차마다 새로 만든다

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = path.resolve(process.env.FM_ROOT ?? path.join(os.homedir(), 'fm-runs'));
export const SRC = path.join(ROOT, '_src');
export const BENCH = path.join(SRC, 'bench');
export const RESULTS = path.join(SRC, 'results');
export const TEMPLATE = path.join(BENCH, 'template');
export const DATA = path.join(TEMPLATE, 'data');
export const CLAUDE_HOME = path.join(ROOT, '_claude');
export const TRANSCRIPTS = path.join(ROOT, '_transcripts');

// agent-browser 는 전역이 아니라 이 레포의 node_modules 에 깐다. 에이전트가 쓸 수 있게 PATH 앞에 붙인다
export const BIN = path.join(REPO, 'node_modules', '.bin');
export const withLocalBin = (env = process.env) => ({ ...env, PATH: `${BIN}${path.delimiter}${env.PATH ?? ''}` });

export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
export const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
export const pins = readJson(path.join(REPO, 'pins.json'));
export const apps = readJson(path.join(REPO, 'apps.json'));

export function app(id) {
  const a = apps.apps.find((x) => x.id === id);
  if (!a) {
    console.error(`apps.json 에 없는 앱이다: ${id}\n고를 수 있는 것: ${apps.apps.map((x) => x.id).join(' ')}`);
    process.exit(2);
  }
  return { ...a, label: apps.labels[a.framework], dir: path.join(ROOT, id) };
}

/** 명령을 실행한다. 실패하면 멈춘다. quiet 이면 출력을 돌려준다 */
export function sh(cmd, args, { cwd, quiet = false, env } = {}) {
  const r = spawnSync(cmd, args, { cwd, env: env ?? process.env, encoding: 'utf8', stdio: quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
  if (r.status !== 0) {
    if (quiet) process.stderr.write(r.stderr ?? '');
    throw new Error(`${cmd} ${args.join(' ')} 가 ${r.status} 로 끝났다 (${cwd ?? process.cwd()})`);
  }
  return r.stdout ?? '';
}

// 작업 폴더의 git 은 기준점을 잡는 데만 쓴다. 네 이름과 이메일이 커밋에 들어가지 않게 고정한다
export const GIT = ['-c', 'user.name=fm', '-c', 'user.email=fm@localhost', '-c', 'commit.gpgsign=false'];

/** Lawson 이 코드 줄 수를 셀 때 쓴 규칙. bench/measure.mjs 의 codeStats 와 같다 */
// 빌드 결과 폴더는 앱의 .gitignore 가 빠뜨려도 세지 않는다. 기준점에는 빌드 결과가 없어서 Lawson 의 숫자와 같게 나온다
const BUILD_DIR = /(^|\/)(dist|build|out|\.next|\.svelte-kit|\.angular|\.output|\.react-router|\.vite|\.vinxi|\.nuxt|server\/dist)\//;
export const SOURCE_FILE = (f) =>
  /\.([cm]?[jt]sx?|vue|svelte|astro|html|css|scss)$/.test(f) && !/\.(test|spec)\.[cm]?[jt]sx?$/.test(f) && !BUILD_DIR.test(f);

export function countSourceLines(appDir) {
  const files = sh('git', ['-c', 'safe.directory=*', 'ls-files', '--cached', '--others', '--exclude-standard', '.'], { cwd: appDir, quiet: true })
    .split('\n')
    .filter((f) => f && fs.existsSync(path.join(appDir, f)));
  const provided = new Set(
    fs
      .readdirSync(path.join(TEMPLATE, 'design'))
      .filter((f) => f.endsWith('.css'))
      .map((f) => fs.readFileSync(path.join(TEMPLATE, 'design', f), 'utf8')),
  );
  let lines = 0;
  for (const f of files) {
    if (!SOURCE_FILE(f)) continue;
    const text = fs.readFileSync(path.join(appDir, f), 'utf8');
    if (provided.has(text) || /automatically generated|auto-generated|@generated|do not edit/i.test(text.slice(0, 500))) continue;
    lines += text.split('\n').filter((l) => l.trim()).length;
  }
  return lines;
}

/** Playwright JSON 보고서에서 테스트마다 결과를 뽑는다. "파일 :: 묶음 › 제목" 형식 */
export function testOutcomes(report) {
  const out = {};
  const walk = (suite, prefix) => {
    for (const spec of suite.specs ?? []) {
      const status = spec.tests.map((t) => t.results.at(-1)?.status ?? 'skipped');
      out[`${spec.file} :: ${[...prefix, spec.title].join(' › ')}`] = status.every((s) => s === 'passed') ? 'passed' : status.find((s) => s !== 'passed');
    }
    for (const child of suite.suites ?? []) walk(child, [...prefix, child.title]);
  };
  for (const s of report.suites ?? []) walk(s, []);
  return out;
}

/** 작업 폴더에서 npm test 를 돌리고 테스트별 결과를 돌려준다 */
export function runTests(dir) {
  const json = path.join(os.tmpdir(), `fm-report-${process.pid}-${Date.now()}.json`);
  const r = spawnSync('npm', ['test', '--', '--reporter=json'], {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: json },
  });
  const log = (r.stdout ?? '') + (r.stderr ?? '');
  if (!fs.existsSync(json)) {
    process.stderr.write(log.slice(-4000));
    return { ok: false, outcomes: {}, log };
  }
  const outcomes = testOutcomes(readJson(json));
  fs.rmSync(json, { force: true });
  return { ok: r.status === 0, outcomes, log };
}
