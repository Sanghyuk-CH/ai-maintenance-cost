# 고치는 비용

이 실험을 정리한 글: [기다리지 않는 테스트 한 줄이 고치는 비용을 50% 올렸다](https://tomorrow-whatever.tistory.com/8)

Nolan Lawson 의 [The AI cost of JavaScript frameworks](https://nolanlawson.com/2026/10/28/the-ai-cost-of-javascript-frameworks/)는 같은 포켓몬 도감 앱을 프레임워크 12개로 **처음부터 만드는** 비용을 쟀다. 이 실험은 그 앱들을 **고치는** 비용을 잰다.

- 출발점: Lawson 의 에이전트가 만든 앱 ([결과 레포](https://github.com/nolanlawson/agent-framework-benchmark-results), `20261026`)
- 프레임워크 6개 × 앱 3개 = 18회차: Next.js, React Router, SvelteKit, Vanilla, Hono+htmx, Angular
- 변경 요청 하나: 목록 정렬(기존 필터 코드를 고친다)과 즐겨찾기(페이지를 넘나드는 브라우저 상태를 새로 만든다). [`change/CHANGES.md`](change/CHANGES.md)
- 모델과 effort 는 Lawson 과 같다 (`claude-opus-5-5`, `high`). 프롬프트도 같은 모양의 한 줄이다

## 무엇을 고정했나

| | Lawson (만들기) | 이 실험 (고치기) |
| --- | --- | --- |
| 출발점 | 빈 `app/` | Lawson 의 에이전트가 만든 `app/` |
| 스펙 | `SPEC.md` | 정렬·즐겨찾기를 더한 `SPEC.md` + `CHANGES.md` |
| 테스트 | 54개 | 70개 (layout 1개 수정, sort 7개, favorites 8개 추가) |
| 실행 | Podman 컨테이너, 권한 전부 허용 | 맥, 파일 수정은 작업 폴더 안만, 셸 허용 |
| 프레임워크 도구 | 공식 스킬·MCP (Next, Svelte, Angular) | 없음. 모두 같은 조건 |
| 비용 | `total_cost_usd` | 같은 값 |

새 테스트는 Lawson 의 정답 구현(gold)으로 확인했다. 변경 전 gold 에서 정확히 22개가 실패하고([목록](change/expected-baseline-failures.json)), 같은 변경을 넣은 gold 에서 70개 모두 통과한다. 회차마다 에이전트를 돌리기 전에 출발점이 같은 22개만 실패하는지 다시 확인한다.

## 돌리는 법

필요한 것: Node 24, git, Claude Code, 디스크 4GB. agent-browser 는 `prepare` 가 이 레포의 `node_modules` 에 깐다. 테스트가 포트 9100, 3100 을 쓴다.

```bash
node scripts/prepare.mjs                # 한 번만. Lawson 레포 두 개와 PokeAPI 데이터 1.7GB
CLAUDE_CONFIG_DIR=~/fm-runs/_claude claude   # 한 번만. /login 하고 /exit. 실험용 설정 폴더에 따로 로그인한다
caffeinate -i node scripts/run-all.mjs   # 18회차. 4~5시간. 맥이 잠들지 않게 caffeinate 로 감싼다. 멈춰도 다시 돌리면 이어서 한다
node scripts/report.mjs                 # results/report.md
```

한 회차만 돌릴 때:

```bash
node scripts/make-workspace.mjs next-5
node scripts/check.mjs next-5
node scripts/run.mjs next-5
node scripts/collect.mjs next-5
```

실험 폴더는 기본값 `~/fm-runs`, `FM_ROOT` 로 바꾼다. 레포 밖이어야 한다.

## 결과

18회차 모두 테스트 70개를 통과했다. 값은 프레임워크마다 앱 3개의 중앙값이다.

| 프레임워크 | 고치는 비용 | 회차 범위 | 만드는 비용 (Lawson) | 고치기/만들기 |
| --- | ---: | ---: | ---: | ---: |
| Next.js | $0.56 | 0.55~0.70 | $3.14 | 0.18 |
| Vanilla | $0.61 | 0.55~0.67 | $2.98 | 0.20 |
| Hono+htmx | $0.67 | 0.66~0.72 | $2.67 | 0.25 |
| React Router | $0.78 | 0.70~0.79 | $3.81 | 0.20 |
| SvelteKit | $0.84 | 0.67~1.11 | $4.28 | 0.20 |
| Angular | $0.85 | 0.71~0.95 | $4.97 | 0.17 |

- 만드는 비용 순위와 고치는 비용 순위의 스피어만 상관(프레임워크 6개): 0.77
- 출발점 코드 줄 수와 고치는 비용의 스피어만 상관(앱 18개): 0.61

전체 표는 `node scripts/report.mjs` 가 `results/report.md` 에 쓴다.

## 두 번 돌린 이유

`results-r1/` 은 첫 실행이다. 정렬 테스트 하나가 페이지를 연 직후 기다리지 않고 `Sort` 옵션을 읽었다(`allInnerTexts()`). 서버에서 그려 보내는 앱은 통과하고, 브라우저에서 데이터를 받은 뒤 그리는 앱은 실패한다. 에이전트 4명(vanilla 셋, angular-1)이 이 테스트를 통과시키려고 렌더링 구조를 바꿨다. vanilla-5는 그러다 원래 있던 테스트 하나를 깨뜨렸다.

테스트를 옵션이 그려질 때까지 기다리게 고치고(`toHaveText`) 18회차를 모두 다시 돌린 것이 `results/` 다. 첫 실행에서 Vanilla 의 중앙값은 $0.93 이었고 다시 잰 값은 $0.61 이다. 같은 조건에서 다른 프레임워크의 중앙값은 두 실행 사이에 7~15% 오르내렸다.

## 결과 파일

`results/<앱 id>/` 에 회차마다 넷이 남는다.

- `summary.json` 비용, 토큰, 시간, 턴, 최종 테스트, 바뀐 줄
- `tests.json` 테스트 70개 각각의 결과
- `app.diff` 에이전트가 바꾼 소스 (줄 수를 세는 파일만)
- `transcript.jsonl` 세션 기록. 홈 경로, 이메일, 토큰을 가렸다

## 알아 둘 것

- 코드 줄 수는 Lawson 의 `measure.mjs` 규칙으로 센다. 그의 저장소 `.gitignore` 에 있는 `data/` 패턴 때문에 앱 안의 `data` 폴더가 빠진 경우가 있다 (angular-2, angular-5). 여기서는 그 폴더까지 센다. 두 값 모두 `apps.json` 에 있다
- 앱 선정: 프레임워크마다 Lawson 의 5회 중 줄 수가 가장 많은 것과 가장 적은 것을 빼고 가운데 3개. Angular 는 측정된 3개 전부
- next-3 의 `app/AGENTS.md` 는 Lawson 의 에이전트가 만든 앱의 일부라서 그대로 둔다
