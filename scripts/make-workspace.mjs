// 앱 하나의 작업 폴더를 만든다. 에이전트는 이 폴더 안에서만 일한다.
// 실행: node scripts/make-workspace.mjs <앱 id>     예: next-5
//
// 폴더 구성은 Lawson 의 에이전트가 받은 저장소와 같다. 다른 것은 셋이다.
//   app/          비어 있지 않다. Lawson 의 에이전트가 만든 앱이 들어 있다 (결과 레포의 <id>/agent/repo/app)
//   SPEC.md       정렬과 즐겨찾기가 들어간 새 버전
//   CHANGES.md    변경 요청서. 무엇이 바뀌었는지만 적었다
//   tests/specs/  layout.spec.mjs 를 고치고 sort.spec.mjs, favorites.spec.mjs 를 더했다
//
// 빼는 것: Lawson 이 프레임워크마다 깐 공식 스킬과 MCP (.claude/, skills-lock.json).
//   모든 프레임워크가 같은 도구로 시작한다. 차이는 프레임워크와 그 위에 쌓인 코드뿐이다
//
// 마지막에 git 기준점을 커밋한다. collect.mjs 가 이 커밋과 비교해 바뀐 줄을 센다.

import fs from 'node:fs';
import path from 'node:path';
import { REPO, RESULTS, TEMPLATE, DATA, pins, app, sh, GIT, countSourceLines } from './lib.mjs';

const id = process.argv[2];
if (!id) {
  console.error('사용법: node scripts/make-workspace.mjs <앱 id>');
  process.exit(2);
}
const a = app(id);
if (!fs.existsSync(path.join(DATA, '.done'))) {
  console.error('데이터가 없다. node scripts/prepare.mjs 를 먼저 돌린다');
  process.exit(2);
}
if (fs.existsSync(a.dir) && fs.readdirSync(a.dir).length) {
  console.error(`폴더가 비어 있지 않다: ${a.dir}\n회차마다 새 폴더를 쓴다. 다시 하려면 폴더를 지운다`);
  process.exit(2);
}
// FM_APP_SOURCE 는 하네스 자체 시험용이다. 실험에서는 쓰지 않는다
const source = process.env.FM_APP_SOURCE ?? path.join(RESULTS, pins.results.run, id, 'agent', 'repo', 'app');
if (!fs.existsSync(path.join(source, 'package.json'))) throw new Error(`결과 레포에 앱이 없다: ${source}`);

// ── 템플릿 ───────────────────────────────────────────────

const skip = new Set(['data', '.data-cache', 'node_modules', 'test-results']);
fs.cpSync(TEMPLATE, a.dir, { recursive: true, filter: (src) => !skip.has(path.basename(src)) || path.dirname(src) !== TEMPLATE });

// ── 변경 요청 ────────────────────────────────────────────

const change = path.join(REPO, 'change');
fs.copyFileSync(path.join(change, 'SPEC.md'), path.join(a.dir, 'SPEC.md'));
fs.copyFileSync(path.join(change, 'CHANGES.md'), path.join(a.dir, 'CHANGES.md'));
for (const f of fs.readdirSync(path.join(change, 'tests', 'specs'))) {
  fs.copyFileSync(path.join(change, 'tests', 'specs', f), path.join(a.dir, 'tests', 'specs', f));
}

// ── 앱 ───────────────────────────────────────────────────

fs.cpSync(source, path.join(a.dir, 'app'), { recursive: true, filter: (src) => path.basename(src) !== 'node_modules' });
fs.symlinkSync(DATA, path.join(a.dir, 'data'));

// ── 설치와 기준점 ────────────────────────────────────────

sh('npm', ['ci', '--silent', '--no-audit', '--no-fund'], { cwd: a.dir });
fs.appendFileSync(path.join(a.dir, '.gitignore'), '/data\ntest-results/\n');
sh('git', ['init', '-q'], { cwd: a.dir });
sh('git', [...GIT, 'add', '-A'], { cwd: a.dir });
sh('git', [...GIT, 'commit', '-q', '-m', `baseline: ${id} + change request`], { cwd: a.dir });
sh('git', ['tag', 'baseline'], { cwd: a.dir });

// 줄 수를 Lawson 과 같은 규칙으로 세는지 확인한다. 다르면 collect 의 줄 변화를 그의 숫자와 나란히 놓을 수 없다
const lines = countSourceLines(path.join(a.dir, 'app'));
if (lines !== a.sourceLines) console.warn(`⚠ 코드 줄 수가 apps.json 과 다르다: ${lines} (기대 ${a.sourceLines})`);

console.log(`작업 폴더를 만들었다: ${a.dir}`);
console.log(`  앱 ${id} (${a.label}) · 코드 ${a.sourceLines}줄`);
console.log(`다음: node scripts/check.mjs ${id}`);
