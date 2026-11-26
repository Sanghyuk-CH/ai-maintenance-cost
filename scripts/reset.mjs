// 한 회차를 처음 상태로 되돌린다. 사용량 한도처럼 에이전트 밖의 이유로 끊긴 회차를 다시 돌릴 때 쓴다.
// 실행: node scripts/reset.mjs <앱 id> [<앱 id> ...]
//
// 지우는 것: 작업 폴더(에이전트가 고치던 코드), 세션 기록, 출발점 확인 결과, results/<id>/
// 지운 회차는 run-all 이 처음부터 다시 돌린다. make-workspace 가 같은 출발점을 새로 만든다.

import fs from 'node:fs';
import path from 'node:path';
import { REPO, ROOT, TRANSCRIPTS, app } from './lib.mjs';

const ids = process.argv.slice(2);
if (!ids.length) {
  console.error('사용법: node scripts/reset.mjs <앱 id> [<앱 id> ...]');
  process.exit(2);
}
for (const id of ids) {
  const a = app(id);
  const targets = [
    a.dir,
    path.join(ROOT, '_check', `${id}.json`),
    path.join(ROOT, '_check', `${id}.log`),
    ...['jsonl', 'info.json', 'stderr.log'].map((ext) => path.join(TRANSCRIPTS, `${id}.${ext}`)),
    path.join(REPO, 'results', id),
  ].filter((p) => fs.existsSync(p));
  for (const p of targets) fs.rmSync(p, { recursive: true, force: true });
  console.log(`${id}: ${targets.length}개를 지웠다`);
}
console.log('다음: node scripts/run-all.mjs');
