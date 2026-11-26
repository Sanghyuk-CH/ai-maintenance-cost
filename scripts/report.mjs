// 결과를 표로 모은다. results/report.md 에 쓴다.
// 실행: node scripts/report.mjs
//
// 표 1  프레임워크별 중앙값. 고치는 비용(이 실험)과 만드는 비용(Lawson)을 나란히 놓는다
// 표 2  앱별 값. 코드 줄 수와 고치는 비용이 같이 움직이는지 보는 재료
// 순위 상관(스피어만)
//   프레임워크 6개: 만드는 비용 순위와 고치는 비용 순위
//   앱 18개: 출발점 코드 줄 수와 고치는 토큰
// 3회 중앙값이다. 순위 상관은 표본이 작아서 방향만 읽는다.

import fs from 'node:fs';
import path from 'node:path';
import { REPO, RESULTS, pins, apps, readJson } from './lib.mjs';

const rows = apps.apps
  .map((a) => ({ a, file: path.join(REPO, 'results', a.id, 'summary.json') }))
  .filter((r) => fs.existsSync(r.file))
  .map((r) => ({ ...r.a, s: readJson(r.file) }));
if (!rows.length) {
  console.error('결과가 없다. run-all 부터');
  process.exit(1);
}

const median = (xs) => {
  const v = xs.filter((x) => x != null).sort((p, q) => p - q);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const rank = (xs) => {
  const sorted = [...xs].map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]);
  const r = Array(xs.length);
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1][0] === sorted[i][0]) j++;
    for (let k = i; k <= j; k++) r[sorted[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
};
const spearman = (xs, ys) => {
  const rx = rank(xs), ry = rank(ys), n = xs.length;
  const mx = rx.reduce((s, v) => s + v, 0) / n, my = ry.reduce((s, v) => s + v, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (rx[i] - mx) * (ry[i] - my);
    dx += (rx[i] - mx) ** 2;
    dy += (ry[i] - my) ** 2;
  }
  return num / Math.sqrt(dx * dy);
};
const f2 = (v) => (v == null ? '-' : v.toFixed(2));
const f1 = (v) => (v == null ? '-' : v.toFixed(1));

const lawson = Object.fromEntries(readJson(path.join(RESULTS, pins.results.run, 'summary.json')).rows.map((r) => [r.framework, r]));
const frameworks = [...new Set(rows.map((r) => r.framework))];

// 세션이 오류로 끝난 회차(사용량 한도 등)는 중앙값과 상관에서 뺀다. 표 2 와 아래 목록에는 남긴다
const valid = (r) => r.s.outcome === 'success';
const fw = frameworks.map((f) => {
  const rs = rows.filter((r) => r.framework === f && valid(r));
  const L = lawson[f];
  return {
    f,
    n: rs.length,
    pass: rs.filter((r) => r.s.tests.total === 70 && r.s.tests.passed === 70).length,
    cost: median(rs.map((r) => r.s.costUSD)),
    tokens: median(rs.map((r) => r.s.tokens.total)),
    wall: median(rs.map((r) => r.s.wallMin)),
    turns: median(rs.map((r) => r.s.turns)),
    churn: median(rs.map((r) => r.s.code.added + r.s.code.removed)),
    files: median(rs.map((r) => r.s.code.filesChanged)),
    buildCost: L?.cost ?? null,
    buildTokens: L?.tokens ?? null,
  };
});
fw.sort((p, q) => (p.cost ?? Infinity) - (q.cost ?? Infinity));

let md = `# 고치는 비용: 프레임워크 6개 × 앱 3개

모델 ${pins.model}, effort ${pins.effort}. 값은 회차 3개의 중앙값이다. 만드는 비용은 Lawson 의 ${pins.results.run} 실행(5회 중앙값)에서 가져왔다.
고치는 비용 순으로 정렬했다.

| 프레임워크 | 통과 | 고치는 비용 ($) | 토큰 (M) | 시간 (분) | 턴 | 바뀐 줄 | 바뀐 파일 | 만드는 비용 ($) | 만드는 토큰 (M) | 고치기/만들기 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
`;
for (const r of fw) {
  md += `| ${r.f} | ${r.pass}/${r.n} | ${f2(r.cost)} | ${f2(r.tokens / 1e6)} | ${f1(r.wall)} | ${r.turns ?? '-'} | ${r.churn ?? '-'} | ${r.files ?? '-'} | ${f2(r.buildCost)} | ${f2(r.buildTokens / 1e6)} | ${r.cost && r.buildCost ? f2(r.cost / r.buildCost) : '-'} |\n`;
}

md += `
## 앱별

| 앱 | 출발 줄 수 | 비용 ($) | 토큰 (M) | 시간 (분) | 테스트 | +줄 | −줄 | 파일 | 권한 거부 | app 밖 수정 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
`;
for (const r of [...rows].sort((p, q) => p.sourceLines - q.sourceLines)) {
  const s = r.s;
  md += `| ${r.id} | ${r.sourceLines} | ${f2(s.costUSD)} | ${f2(s.tokens.total / 1e6)} | ${f1(s.wallMin)} | ${s.tests.passed}/${s.tests.total} | ${s.code.added} | ${s.code.removed} | ${s.code.filesChanged} | ${s.permissionDenials} | ${s.touchedOutsideApp.length ? '예' : ''} |\n`;
}

const both = fw.filter((r) => r.cost != null && r.buildCost != null);
const ok = rows.filter((r) => valid(r) && r.s.tokens.total);
md += `
## 순위 상관 (스피어만)

- 프레임워크 ${both.length}개, 만드는 비용 ↔ 고치는 비용: ${both.length > 2 ? f2(spearman(both.map((r) => r.buildCost), both.map((r) => r.cost))) : '-'}
- 앱 ${ok.length}개, 출발 줄 수 ↔ 고치는 토큰: ${ok.length > 2 ? f2(spearman(ok.map((r) => r.sourceLines), ok.map((r) => r.s.tokens.total))) : '-'}

1 이면 순위가 같고 0 이면 관계가 없고 −1 이면 거꾸로다.
`;

const flags = rows.filter((r) => r.s.permissionDenials || r.s.touchedOutsideApp.length || r.s.timedOut || r.s.outcome !== 'success');
if (flags.length) {
  md += `\n## 조건이 어긋난 회차\n\n${flags
    .map((r) => `- ${r.id}: ${[r.s.outcome !== 'success' && `결과 ${r.s.outcome}`, r.s.timedOut && '시간 초과', r.s.permissionDenials && `권한 거부 ${r.s.permissionDenials}회`, r.s.touchedOutsideApp.length && `app 밖 수정 ${r.s.touchedOutsideApp.length}건`].filter(Boolean).join(', ')}`)
    .join('\n')}\n`;
}

fs.writeFileSync(path.join(REPO, 'results', 'report.md'), md);
console.log(md);
