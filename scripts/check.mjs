// 에이전트를 돌리기 전에 출발점을 확인한다.
// 실행: node scripts/check.mjs <앱 id>
//
// 작업 폴더를 복사한 곳에서 npm test 를 돌린다. 작업 폴더 자체에는 node_modules 나 빌드 결과를 남기지 않는다.
// 통과 조건: 실패하는 테스트가 change/expected-baseline-failures.json 의 22개와 정확히 같다.
//   그보다 많이 실패하면 앱이 이 맥에서 원래부터 깨져 있다는 뜻이다. 그 앱은 빼고 이유를 기록한다
//   그보다 적게 실패하면 새 테스트가 변경 전 앱을 통과시킨다는 뜻이다. 테스트가 잘못됐다
// 이 22개는 정답 구현(Lawson 의 gold)으로 확인했다. 변경 전 gold 에서 22개 실패, 변경 후 gold 에서 70개 모두 통과.

import fs from 'node:fs';
import path from 'node:path';
import { REPO, ROOT, app, readJson, writeJson, runTests } from './lib.mjs';

const id = process.argv[2];
const a = app(id);
if (!fs.existsSync(path.join(a.dir, '.git'))) {
  console.error(`작업 폴더가 없다: ${a.dir}\n먼저 node scripts/make-workspace.mjs ${id}`);
  process.exit(2);
}

const scratch = path.join(ROOT, '_check', id);
fs.rmSync(scratch, { recursive: true, force: true });
fs.mkdirSync(path.dirname(scratch), { recursive: true });
fs.cpSync(a.dir, scratch, { recursive: true, verbatimSymlinks: true });

console.log(`${id}: 출발점에서 npm test 를 돌린다 (설치와 빌드 포함, 몇 분 걸린다)`);
const started = Date.now();
const { outcomes, log } = runTests(scratch);
fs.rmSync(scratch, { recursive: true, force: true });

const expected = new Set(readJson(path.join(REPO, 'change', 'expected-baseline-failures.json')));
const failed = Object.entries(outcomes).filter(([, s]) => s !== 'passed').map(([t]) => t);
const extra = failed.filter((t) => !expected.has(t));
const missing = [...expected].filter((t) => outcomes[t] === 'passed');
const total = Object.keys(outcomes).length;
const ok = total === 70 && extra.length === 0 && missing.length === 0;

const out = path.join(ROOT, '_check', `${id}.json`);
writeJson(out, { id, ok, total, failed: failed.length, extra, missing, seconds: Math.round((Date.now() - started) / 1000) });
if (!total) fs.writeFileSync(path.join(ROOT, '_check', `${id}.log`), log);

console.log(`  테스트 ${total}개 · 실패 ${failed.length}개 (기대 22개)`);
if (extra.length) console.log(`  기대 밖 실패 ${extra.length}개:\n${extra.map((t) => `    ${t}`).join('\n')}`);
if (missing.length) console.log(`  실패해야 하는데 통과 ${missing.length}개:\n${missing.map((t) => `    ${t}`).join('\n')}`);
if (!total) console.log(`  테스트가 돌지 않았다. 로그: ${path.join(ROOT, '_check', `${id}.log`)}`);
console.log(ok ? `  통과. 다음: node scripts/run.mjs ${id}` : '  ✘ 출발점이 기대와 다르다. 이 앱은 돌리지 않는다');
process.exit(ok ? 0 : 1);
