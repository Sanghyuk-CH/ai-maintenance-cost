// 18회차를 차례로 돌린다. 회차마다 make-workspace → check → run → collect.
// 실행: node scripts/run-all.mjs            (이미 끝난 회차는 건너뛴다. 중간에 멈춰도 다시 돌리면 이어서 한다)
//
// 순서: 세 바퀴를 돈다. 바퀴마다 프레임워크 순서를 한 칸씩 돌린다.
//   한 프레임워크를 몰아서 돌리면 시간대나 서버 상태가 그 프레임워크에만 겹친다
// 한 회차가 실패해도 멈추지 않는다. 끝에 무엇이 빠졌는지 찍는다.
// 시간: 회차당 15분 안팎. 전체 4~5시간. 자기 전에 켜 두는 것을 권한다.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO, ROOT, TRANSCRIPTS, CLAUDE_HOME, apps } from './lib.mjs';

// 로그인 확인: 실험용 설정 폴더로 짧은 요청을 하나 보낸다. 실패하면 18회차를 시작하지 않는다
{
  const r = spawnSync('claude', ['-p', 'Reply with: ok', '--model', 'claude-haiku-5-5'], {
    env: { ...process.env, CLAUDE_CONFIG_DIR: CLAUDE_HOME },
    encoding: 'utf8',
    timeout: 120_000,
  });
  if (r.status !== 0) {
    console.error(`실험용 설정 폴더(${CLAUDE_HOME})로 로그인이 안 된다.\n한 번만: CLAUDE_CONFIG_DIR=${CLAUDE_HOME} claude 를 열고 /login 한 뒤 /exit\n${(r.stderr || r.stdout || '').slice(0, 500)}`);
    process.exit(2);
  }
}

const frameworks = [...new Set(apps.apps.map((a) => a.framework))];
const byFramework = Object.fromEntries(frameworks.map((f) => [f, apps.apps.filter((a) => a.framework === f)]));
const order = [];
for (let round = 0; round < 3; round++) {
  const fw = [...frameworks.slice(round * 2), ...frameworks.slice(0, round * 2)];
  for (const f of fw) order.push(byFramework[f][round].id);
}

const stepCode = (script, id) => spawnSync('node', [path.join(REPO, 'scripts', script), id], { stdio: 'inherit' }).status;
const step = (script, id) => stepCode(script, id) === 0;
const log = (line) => {
  console.log(line);
  fs.appendFileSync(path.join(ROOT, '_run-all.log'), `${new Date().toISOString()} ${line}\n`);
};

const skipped = [];
for (const [i, id] of order.entries()) {
  const tag = `[${i + 1}/${order.length}] ${id}`;
  if (fs.existsSync(path.join(REPO, 'results', id, 'summary.json'))) {
    log(`${tag} 이미 끝났다. 건너뛴다`);
    continue;
  }
  if (fs.existsSync(path.join(TRANSCRIPTS, `${id}.jsonl`))) {
    log(`${tag} 돌렸는데 수집이 안 됐다. 수집만 한다`);
    if (!step('collect.mjs', id)) skipped.push(`${id} (수집 실패)`);
    continue;
  }
  log(`${tag} 시작`);
  if (!fs.existsSync(path.join(ROOT, id, '.git')) && !step('make-workspace.mjs', id)) {
    skipped.push(`${id} (작업 폴더)`);
    continue;
  }
  if (!step('check.mjs', id)) {
    skipped.push(`${id} (출발점 확인 실패)`);
    log(`${tag} 출발점 확인 실패. 건너뛴다`);
    continue;
  }
  // 실패해도 기록이 있으면 수집한다. 시간 초과도 결과다. 사용량 한도(3)만은 예외다
  if (stepCode('run.mjs', id) === 3) {
    log(`${tag} 사용량 한도에 걸렸다. 여기서 멈춘다. 한도가 풀리면 node scripts/reset.mjs ${id} 후 run-all 을 다시 돌린다`);
    process.exit(3);
  }
  if (!step('collect.mjs', id)) skipped.push(`${id} (수집 실패)`);
  log(`${tag} 끝`);
}

log(skipped.length ? `빠진 회차 ${skipped.length}개: ${skipped.join(', ')}` : '18회차를 모두 마쳤다');
console.log('\n다음: node scripts/report.mjs');
