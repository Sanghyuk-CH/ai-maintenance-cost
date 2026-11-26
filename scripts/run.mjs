// 에이전트 한 회차를 돌린다. 끝날 때까지 손대지 않는다.
// 실행: node scripts/run.mjs <앱 id>
//
// Lawson 과 같은 것
//   claude -p 헤드리스, 같은 모델과 effort (pins.json), stream-json 기록, 한 줄짜리 프롬프트
//   비용은 Claude Code 가 기록에 남기는 total_cost_usd 를 그대로 쓴다. Lawson 의 비용 열과 같은 값이다
// Lawson 과 다른 것
//   컨테이너가 아니다. 네 맥에서 돈다. 그래서 권한을 다 풀지 않는다
//     파일 수정은 작업 폴더 안에서만 묻지 않고 허용한다 (acceptEdits)
//     셸 명령과 웹 검색은 허용한다. npm 과 빌드, 테스트를 돌려야 한다
//     그 밖에 권한이 필요한 호출은 거부된다. 거부된 횟수를 collect.mjs 가 센다
//   CLAUDE_CONFIG_DIR 를 빈 폴더(_claude)로 둔다. 네 CLAUDE.md, 스킬, 플러그인, 메모리, MCP 가 섞이지 않는다
//   그래서 로그인 정보도 따로 줘야 한다. CLAUDE_CODE_OAUTH_TOKEN(claude setup-token 으로 만든다) 이나 ANTHROPIC_API_KEY
//
// 기록은 _transcripts/<id>.jsonl 에 쓴다. 작업 폴더 밖이라 에이전트가 읽지 못한다.

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { ROOT, CLAUDE_HOME, TRANSCRIPTS, pins, app, readJson, writeJson, withLocalBin } from './lib.mjs';

const id = process.argv[2];
const a = app(id);

const check = path.join(ROOT, '_check', `${id}.json`);
if (!fs.existsSync(check) || !readJson(check).ok) {
  console.error(`출발점 확인을 통과하지 않았다. 먼저 node scripts/check.mjs ${id}`);
  process.exit(2);
}
// 로그인: CLAUDE_CODE_OAUTH_TOKEN 이 있으면 그것을 쓴다. 없으면 _claude 폴더에 저장된 로그인을 쓴다.
//   한 번만: CLAUDE_CONFIG_DIR=~/fm-runs/_claude claude  → /login → 끝나면 /exit
if (!process.env.CLAUDE_CODE_OAUTH_TOKEN && !process.env.ANTHROPIC_API_KEY) {
  console.log(`  토큰 없이 ${CLAUDE_HOME} 에 저장된 로그인을 쓴다`);
}
const transcript = path.join(TRANSCRIPTS, `${id}.jsonl`);
if (fs.existsSync(transcript)) {
  console.error(`이미 돌렸다: ${transcript}\n다시 하려면 작업 폴더와 기록을 지우고 make-workspace 부터 한다`);
  process.exit(2);
}

fs.mkdirSync(CLAUDE_HOME, { recursive: true });
fs.mkdirSync(TRANSCRIPTS, { recursive: true });
const mcp = path.join(CLAUDE_HOME, 'mcp.json');
fs.writeFileSync(mcp, '{ "mcpServers": {} }\n');

// Lawson 의 프롬프트와 같은 모양. 무엇을 바꾸는지는 CHANGES.md 가 말한다
const prompt =
  `In this repo, app/ is a Pokédex built with ${a.label} from SPEC.md. ` +
  `Implement the change request in CHANGES.md in the existing codebase, keeping ${a.label}. ` +
  'Work autonomously until `npm test` passes.';

const env = { ...withLocalBin(), CLAUDE_CONFIG_DIR: CLAUDE_HOME };
const claudeVersion = spawnSync('claude', ['--version'], { env, encoding: 'utf8' }).stdout.trim();
const args = [
  '-p', prompt,
  '--model', pins.model,
  '--effort', pins.effort,
  '--strict-mcp-config', '--mcp-config', mcp,
  '--permission-mode', 'acceptEdits',
  // Read: 에이전트가 /tmp 에 찍은 스크린숏을 열 때 권한이 필요했다 (r1 의 vanilla-5 에서 2회 거부). 읽기만 허용한다
  '--allowedTools', 'Read', 'Bash', 'WebFetch', 'WebSearch',
  '--output-format', 'stream-json', '--verbose',
];

const info = { id, framework: a.framework, label: a.label, prompt, model: pins.model, effort: pins.effort, claudeVersion, started: new Date().toISOString() };
writeJson(path.join(TRANSCRIPTS, `${id}.info.json`), info);
console.log(`${id}: 에이전트를 시작한다 (${a.label}, ${pins.model}, effort ${pins.effort})`);
console.log(`  기록: ${transcript}`);

const out = fs.openSync(transcript, 'w');
const err = fs.openSync(path.join(TRANSCRIPTS, `${id}.stderr.log`), 'w');
const child = spawn('claude', args, { cwd: a.dir, env, stdio: ['ignore', out, err] });

const LIMIT_MIN = 120;
const timer = setTimeout(() => {
  console.error(`  ${LIMIT_MIN}분을 넘었다. 멈춘다`);
  info.timedOut = true;
  child.kill('SIGTERM');
}, LIMIT_MIN * 60_000);

// 진행 상황: 1분마다 기록 크기만 찍는다
const tick = setInterval(() => {
  const kb = Math.round(fs.statSync(transcript).size / 1024);
  const min = Math.round((Date.now() - Date.parse(info.started)) / 60_000);
  console.log(`  ${min}분 · 기록 ${kb}KB`);
}, 60_000);

child.on('exit', (code) => {
  clearTimeout(timer);
  clearInterval(tick);
  info.ended = new Date().toISOString();
  info.exitCode = code;
  const last = fs.readFileSync(transcript, 'utf8').trim().split('\n').pop() ?? '';
  let result = {};
  try {
    result = JSON.parse(last);
  } catch {}
  if (result.type === 'result' && result.is_error && result.api_error_status === 429) {
    info.limitHit = result.result ?? '429';
    writeJson(path.join(TRANSCRIPTS, `${id}.info.json`), info);
    console.error(`  ✘ 사용량 한도에 걸렸다: ${info.limitHit}\n  이 회차는 무효다. 한도가 풀린 뒤 node scripts/reset.mjs ${id} 하고 다시 돌린다`);
    process.exit(3);
  }
  writeJson(path.join(TRANSCRIPTS, `${id}.info.json`), info);
  console.log(`  끝났다 (종료 코드 ${code}). 다음: node scripts/collect.mjs ${id}`);
  process.exit(code === 0 ? 0 : 1);
});
