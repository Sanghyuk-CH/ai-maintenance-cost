// 한 번만 돌린다. Lawson 의 벤치마크와 결과를 고정 커밋으로 받고, PokeAPI 데이터를 준비한다.
// 실행: node scripts/prepare.mjs
//
// 데이터는 GitHub 의 PokeAPI 저장소에서 1.7GB 쯤 받는다. 처음 한 번만 오래 걸린다.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO, ROOT, SRC, BENCH, RESULTS, TEMPLATE, DATA, CLAUDE_HOME, TRANSCRIPTS, BIN, withLocalBin, pins, sh } from './lib.mjs';

const version = (cmd, args = ['--version']) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', env: withLocalBin() });
  return r.status === 0 ? r.stdout.trim().split('\n')[0] : null;
};

// ── 도구 확인 ────────────────────────────────────────────

const node = process.versions.node;
const problems = [];
if (Number(node.split('.')[0]) < 24) problems.push(`Node ${node}. Lawson 은 24.22.1 을 썼다. 이 폴더에서 nvm use 로 맞춘다 (.nvmrc)`);
else if (node !== fs.readFileSync(path.join(REPO, '.nvmrc'), 'utf8').trim())
  console.warn(`⚠ Node ${node}. Lawson 은 24.22.1 이다. 그대로 가도 되지만 같은 조건을 원하면 nvm use 후 다시 돌린다`);
const claude = version('claude');
if (!claude) problems.push('claude 가 없다. Claude Code 를 설치한다');
// agent-browser: SPEC.md 가 설치돼 있다고 말한다. 전역이 아니라 이 레포에 깐다 (package.json)
if (!fs.existsSync(path.join(BIN, 'agent-browser'))) sh('npm', ['install', '--silent', '--no-audit', '--no-fund'], { cwd: REPO });
const ab = version(path.join(BIN, 'agent-browser'));
if (!ab) problems.push('agent-browser 를 레포에 깔지 못했다. npm install 의 출력을 본다');
console.log(`node ${node} · claude ${claude ?? '-'} · agent-browser ${ab ?? '-'}`);
// Claude Code 는 작업 폴더의 상위 폴더에 있는 CLAUDE.md 도 읽는다. 실험 폴더 위에 있으면 조건이 섞인다
for (let d = path.dirname(ROOT); ; d = path.dirname(d)) {
  for (const f of ['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md']) {
    if (fs.existsSync(path.join(d, f))) problems.push(`${path.join(d, f)} 가 있다. 에이전트가 읽는다. FM_ROOT 를 다른 곳으로 옮기거나 파일을 치운다`);
  }
  if (d === path.dirname(d)) break;
}
if (problems.length) {
  console.error('\n먼저 고칠 것:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}

// ── Lawson 저장소 ───────────────────────────────────────

function checkout(dir, { repo, commit }) {
  if (fs.existsSync(path.join(dir, '.git'))) {
    const head = sh('git', ['rev-parse', 'HEAD'], { cwd: dir, quiet: true }).trim();
    if (head === commit) return console.log(`있다: ${dir} (${commit.slice(0, 7)})`);
    throw new Error(`${dir} 가 ${head.slice(0, 7)} 이다. pins.json 은 ${commit.slice(0, 7)}. 폴더를 지우고 다시 돌린다`);
  }
  fs.mkdirSync(dir, { recursive: true });
  sh('git', ['init', '-q'], { cwd: dir });
  sh('git', ['remote', 'add', 'origin', repo], { cwd: dir });
  sh('git', ['fetch', '-q', '--depth', '1', 'origin', commit], { cwd: dir });
  sh('git', ['checkout', '-q', 'FETCH_HEAD'], { cwd: dir });
  console.log(`받았다: ${dir} (${commit.slice(0, 7)})`);
}

fs.mkdirSync(SRC, { recursive: true });
checkout(BENCH, pins.benchmark);
checkout(RESULTS, pins.results);

// ── 데이터 ───────────────────────────────────────────────

if (fs.existsSync(path.join(DATA, '.done'))) console.log(`데이터 있다: ${DATA}`);
else {
  console.log('PokeAPI 데이터를 받는다 (1.7GB)');
  sh(path.join(TEMPLATE, 'scripts', 'setup-data.sh'), [], { cwd: TEMPLATE });
}

// ── 테스트 브라우저 ──────────────────────────────────────

sh('npm', ['ci', '--silent', '--no-audit', '--no-fund'], { cwd: TEMPLATE });
// agent-browser 가 쓸 브라우저. Lawson 의 컨테이너도 설치 뒤 이 명령을 한 번 돌렸다
sh(path.join(BIN, 'agent-browser'), ['install'], { env: withLocalBin() });
sh('npx', ['playwright', 'install', 'chromium'], { cwd: TEMPLATE });

fs.mkdirSync(CLAUDE_HOME, { recursive: true });
fs.mkdirSync(TRANSCRIPTS, { recursive: true });
console.log(`\n준비됐다: ${ROOT}`);
