# On-Premise LLM TCO Simulator 적용 프로필

e2e-playbook 범용 절차를 On-Premise LLM TCO Simulator(온프레미스·하이브리드·클라우드 GPU·상용 API 도입 비용 비교 앱)에 쓸 때의 기준이다.
범용 절차(`phases.md`, `checklist.md`)는 그대로 두고, 이 파일이 화면·계산·업무 기준을 덧붙인다.

## 1. 앱 구조 (2026-12-26 기준)
- 단일 HTML 앱: `index.html`. `local_llm_calculator_v2.html`은 **완전히 같은 사본**이다. 고칠 때 `cp index.html local_llm_calculator_v2.html`로 맞춘다(CI가 비교한다).
- 운영 주소: https://greeme99.github.io/On-Premise_LLM-TCO-Simulator/ (GitHub Pages, main 브랜치 루트를 그대로 배포. 빌드 없음).
- 외부 스크립트 없음. 네트워크는 "OpenRouter 시세 갱신"(사용자 확인 후 `openrouter.ai/api/v1/models` 조회)만 쓴다.
- 서버·로그인·저장소(localStorage) 없음. 저장은 JSON 파일 내려받기·불러오기뿐이다.
- 테스트 진입점: `window.__LLM_CALC__ = {getState, setState, workload, vram, costs, recommendations, showView}`.
- 재실행: `tests/e2e-harness.js`(jsdom, 머리말에 사용법) → `tests/check-results.js`(실패·오류가 있으면 종료 코드 1). 시나리오 북은 `node tests/make-scenario-book.js result.json > docs/E2E_시나리오북.md`로 다시 만든다.
- CI: `.github/workflows/e2e.yml`. PR·main 푸시마다 사본 동기화 + 하네스 + 판정. main 푸시 뒤에는 운영 사이트가 같은 `index.html`을 내보낼 때까지 기다렸다가 `--smoke`(@smoke 시나리오)를 운영 파일로 다시 돈다.

### 화면 (라우트 없음, `showView(id)`로 `<section class="view">` 전환)
| 메뉴 | view id | 핵심 함수 |
|---|---|---|
| 대시보드 | `resultsView` | `renderResults`, `buildLineChartSvg`, `buildBarChartSvg`, `buildDonutSvg` |
| 조건 입력 | `quickView` | `formToState`, `syncForms`, 오른쪽 실시간 요약 `renderSide` |
| 가이드 진단 | `wizardView` | `wizardSteps`(6단계), `renderWizard`, `renderWizardSummary` |
| HW·모델 시세 | `catalogView` | `renderCatalog`, `refreshOpenRouter`, 카탈로그 JSON 내보내기·불러오기(`validateCatalog`) |
| 플레이북 | `playbookView` | 레지스트리 `PLAYBOOKS`(권·사례), `renderPlaybook`, `openPlaybookCase`(데모 열기, 입력이 있으면 확인 창) |
| 용어·산식 | `glossaryView` | 정적 설명 |
| 사용자 설명서 | `guideView` | 정적 설명 + 레지스트리 `MANUAL_TOPICS`(화면별 사용법), `renderManual` |
| 왼쪽 하단 도구 | — | 저장(JSON)·불러오기(`validateProject`)·CSV(`exportCsv`)·인쇄·입력 초기화 |

주소 해시 `#playbook`, `#playbook/PB1-03`(사례 조건 적용), `#manual`, `#dashboard`, `#input`, `#wizard`, `#catalog`, `#glossary`로 화면을 바로 연다. 화면은 라우트가 없으므로 플레이북 메뉴 경로의 마지막 단계는 "메뉴 > 영역(예: 06 · Finance) > 칸 이름"으로 적고, 링크는 `data-go="<view id>"`로 연다.

### 계산 규칙 (산출 기준)
| 값 | 식 | 위치 |
|---|---|---|
| 월 입력 토큰 | 일 활성 × 1인당 요청 × 월 가동일 × (요청당 입력 + RAG 켜면 RAG 컨텍스트) | `workload` |
| 이미지·음성·영상 | 해당 모달리티를 고른 경우만 일 분량 × 가동일 | `workload` |
| 권장 VRAM | (가중치 P×bit/8×1.08 + KV P×(ctx/8192)×동시×0.02(MoE 0.012) + 런타임 max(2, 가중치×0.12) + 멀티모달 4/6) × 1.15 | `vram` |
| 추정 속도 | (factor×42) ÷ (활성 B/14) × 양자화 계수(4bit 1.25·5bit 1.1·8bit 0.92·16bit 0.72) ÷ (1+(동시−1)×0.22), MoE 활성 B = max(3, P×0.22) | `estimateTokPerSec` |
| 속도 목표 | 빠름 40+ · 일반 18+ · 여유 8+ tok/s | `meetsLatency` |
| 최적 온프레미스 HW | 권장 VRAM을 담는 후보 중 속도 목표를 만족하는 최저가 → 없으면 최저가(저속) → 담는 HW가 없으면 가장 큰 HW + VRAM 부족 경고 | `pickOnpremHw` |
| 상용 API | 설치 350 + (입력×단가×(1−캐시율×0.75) + 출력×단가 + 멀티모달)×환율 ÷1만 ×개월 + 운영 300/년 | `costs` |
| 온프레미스 | HW(또는 사용자 견적) + 구축(400 + RAG 250 + 파인튜닝 350) + 연 (전력 + HW×유지보수율 + 인건비) × 연수 | `costs` |
| 전력 | (GPU TDP + 기본 150W, VRAM 200GB 이상 300W) × PUE ÷1000 × 연 가동시간(2,000·4,200·8,760h) × 원/kWh | `costs` |
| 클라우드 GPU | 구축(300 + RAG 180 + 파인튜닝 200) + 시간당 USD × 월 시간 × 환율 × **대수** × 개월 + 인건비×0.65/년. 대수 = max(VRAM ÷ 인스턴스 메모리, 속도 목표를 맞추는 대수(1대에 1명도 못 맞추면 늘리지 않음), 월 출력 토큰 ÷ 대당 처리량×이용률 50%), 최대 32대 | `cloudPlan`, `costs` |
| 하이브리드 | 온프레미스 CapEx×0.72 + 220 + 연 (온프레미스 OpEx×0.72 + API 연비용×(1−Local 비율) + 150) × 연수 | `costs` |
| 손익분기 | API 월(운영 포함) > 온프레미스 월 OpEx일 때 ceil((온프레미스 CapEx − API 설치) ÷ 월 차액) | `costs` |
| 적합도 점수 | 7개 지표 × 프리셋 가중치, 운영 역량 낮음 −12, 기밀·민감 개인정보 +7, 저속 −8 (온프레미스) | `recommendations` |
| 보안 제외 | 외부 전송 금지·망분리·국외 이전 금지 중 하나라도 켜면 상용 API·클라우드·하이브리드 제외 | `recommendations` |
| VAT | 포함을 켜면 HW·구축·API·클라우드·전력에 ×(1+세율) (인건비 제외) | `costs` |

### 데모 데이터
| 이름 | 내용 |
|---|---|
| 기본 입력값 `defaults` | 직원 100·일 활성 35·동시 6, 요청 25건/일, 입력 1,800·출력 500 토큰, 22일, RAG 1,500, 24B·4bit·Dense, 32K, 일반 속도, 3년, 환율 1,350, 전기 165원·PUE 1.25, 인건비 1,500만원 |
| 내장 HW 카탈로그 `seedHardware` | 16종(CPU 워크스테이션~8× H200 HGX, 클라우드 GPU), 완본체 시세(만원)·TDP·성능 계수 |
| 내장 모델 카탈로그 `seedModels` | Local 8종(Qwen3·Mistral·Llama·gpt-oss), API 3종(Gemini 2.5 Flash, GPT-4.1 Mini, Claude Sonnet 4) |

## 2. TCO·VRAM 시나리오 축
시나리오는 "조건 입력 → 산정(VRAM·속도·비용) → 추천 → 저장·보고" 한 바퀴를 단위로 만든다.

| 축 | 볼 것 | 근거 화면·코드 |
|---|---|---|
| 업무량 | 사용자·요청·토큰·가동일·RAG가 월 토큰과 API 비용에 그대로 이어지는지 | 조건 입력 02, 대시보드 KPI |
| 모델·메모리 | 규모·양자화·컨텍스트·동시 사용자·MoE가 VRAM 퍼널과 HW 후보를 바꾸는지 | 조건 입력 03·07, VRAM 퍼널 |
| HW 선택 | 담을 수 있는가 → 속도 목표 → 가격 순서, 담을 HW가 없을 때 경고 | 권장 HW TOP 5, KPI 3 |
| 보안 | 외부 전송 금지·망분리·국외 이전 금지가 외부 처리 대안을 모두 빼는지 | 조건 입력 04, TCO 비교표 |
| 재무 가정 | 기간·VAT·환율·전력·PUE·유지보수·사용자 견적이 TCO·손익분기에 반영되는지 | 조건 입력 06, 도넛, 누적 추이 |
| 우선순위 | 프리셋(균형·비용·보안·성능·운영)에 따라 1순위가 바뀌는지 | 적합도 점수 |
| 시세 | 카탈로그 수정·불러오기·OpenRouter 갱신이 즉시 반영되고, 틀린 파일은 거부되는지 | HW·모델 시세 |
| 출력 | JSON 저장·불러오기 왕복, CSV 값 = 화면 값, 수식 주입 방지 | 왼쪽 하단 도구 |

## 3. 추가 체크리스트 (범용 `checklist.md`에 더해)
- [ ] 숫자 칸을 비우거나 범위 밖 값을 넣어도 0·음수·무한대로 계산하지 않고 안내한다. 입력 중인 칸은 다시 쓰지 않는다.
- [ ] 보안 필수조건이 하나라도 켜지면 외부로 한 건이라도 보내는 방식(API·클라우드·하이브리드)은 추천되지 않는다.
- [ ] 권장 VRAM을 담는 HW가 없으면 그 사실을 화면에 알린다(작은 HW로 조용히 계산하지 않음).
- [ ] 선택하지 않은 모달리티(이미지·음성·영상) 비용은 0이다.
- [ ] 화면 문구의 기준값(속도 목표 tok/s 등)이 실제 판정 코드와 같다.
- [ ] 프로젝트·카탈로그 파일에 허용 밖 값이 있어도 화면이 깨지지 않는다(교정 또는 행 번호와 함께 거부).
- [ ] `index.html`과 `local_llm_calculator_v2.html`이 같다.
- [ ] 같은 입력이면 같은 결과(난수 없음). 시세 기준일(DATA_DATE)을 바꾸면 신뢰도 표시가 따라간다.
- [ ] 플레이북 사례의 결과 수치는 하네스가 엔진으로 다시 계산해 확인한다.

## 4. 플레이북

Playbook-01(도입 방식 의사결정) 8건 PB1-01~08이 `PLAYBOOKS`에 있다. 사례마다 `patch`(기본값 위에 덮어쓸 조건)와 `expect`(엔진 값)를 두고, 하네스가 데모 열기 → 엔진 재계산 → 결과 문구의 수치 포함 여부를 확인한다. 새 권(Playbook-02 …)은 `PLAYBOOKS`에 항목을 더하고, 사례 ID는 `PB2-01`처럼 전역 유일하게 붙인다.

### Playbook-01 구성(처음 정한 후보)
| 상황 | 화면 | 확인할 결과 |
|---|---|---|
| 중소 제조사 사내 RAG 챗봇 첫 도입(기본값) | 대시보드 | 1순위·3년 TCO·권장 HW |
| 망분리 필수(설계·영업비밀 문서) | 조건 입력 04 | 외부 대안 제외, 온프레미스 단독 |
| 전사 확대(활성 300·동시 40) | 조건 입력 02 | VRAM·HW 상향, 손익분기 |
| MoE 모델로 속도 확보 | 조건 입력 07 | tok/s·HW 등급 변화 |
| 공급사 견적 반영·VAT 포함 보고 | 조건 입력 06·07 | 신뢰도·VAT 포함 금액 |
| 이미지 검사 리포트 요약(멀티모달) | 조건 입력 01 | VRAM·API 멀티모달 비용 |
| 24×7 서비스 전력 비용 | 조건 입력 03·06 | 전력·PUE 영향 |
| 너무 큰 모델(VRAM 부족) 대응 | 조건 입력 07 | 경고·양자화 낮추기 효과 |
