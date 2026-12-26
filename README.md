# On-Premise LLM TCO Simulator

기업 및 팀 환경에서 **온프레미스 Local LLM**, **하이브리드**, **클라우드 GPU**, **상용 API** 도입 방식의 총소유비용(TCO), 권장 VRAM, 예상 추론 속도(`tok/s`)를 비교·시뮬레이션하는 단일 파일 기반 웹 애플리케이션입니다.

## 🚀 라이브 데모 & 저장소

- **GitHub Pages**: [https://greeme99.github.io/On-Premise_LLM-TCO-Simulator/](https://greeme99.github.io/On-Premise_LLM-TCO-Simulator/)
- **GitHub Repository**: [https://github.com/greeme99/On-Premise_LLM-TCO-Simulator](https://github.com/greeme99/On-Premise_LLM-TCO-Simulator)

---

## ✨ 주요 기능

### 1. 대시보드 (Dashboard)
- **4대 핵심 KPI 카드**: 1순위 추천 방식 및 TCO, 월간 처리 토큰량, 권장 VRAM 및 최적 HW, 100만 토큰당 실질 단가
- **누적 TCO 추이 차트**: 온프레미스 vs 상용 API의 월별 누적 비용 인터랙티브 호버 차트 (`누적 추이` / `방식 비교` 막대 전환 지원)
- **온프레미스 비용 구성비 도넛 차트**: HW 도입비, 운영 인건비, 구축·유지보수, 전력·냉각(PUE) 비중 시각화
- **적합도 점수 바 & VRAM 메모리 산정 퍼널**: 가중치·KV 캐시·런타임·멀티모달·안전 여유(15%) 단계별 표시
- **권장 HW TOP 5 & TCO 비교표**: 추정 속도(`tok/s`), 완본체 시세, 보안 제외 및 속도 적합성 배지 표시

### 2. 메뉴 구성
| 메뉴 | 설명 |
| --- | --- |
| **대시보드** | 핵심 KPI, 인터랙티브 차트, 추천 하드웨어·모델 및 TCO 비교표 |
| **조건 입력** | 업무 유형, 사용자·요청량, 성능·보안, 전력·PUE·VAT, 모델 규모·양자화 상세 입력 |
| **가이드 진단** | 6단계 질문에 답하며 빠르게 기본 시나리오와 1순위 방식 도출 |
| **HW·모델 시세** | 2026-12 완본체 HW 시세(16종)와 API/Local 모델 단가 직접 수정 및 OpenRouter 시세 갱신 |
| **플레이북** | 도입 상황별 현장 사례 8건(Playbook-01): 질문 → 조건 → 결과 → 판단, "데모 열기"로 사례 조건 즉시 계산 (`#playbook/PB1-03` 주소로 바로 열기) |
| **용어·산식** | VRAM, KV 캐시, CapEx/OpEx, 프롬프트 캐싱, `tok/s` 내부 계산 공식 안내 |
| **사용자 설명서** | 화면별 사용법 7주제, 빠른 시작 4단계, 입력값 설정 팁, 결과 해석 가이드, 저장·내보내기 방법, FAQ |

### 3. 2026년 12월 기준 현실화 시세 및 산식
- **완본체 기준 하드웨어 시세**: GPU 단품이 아닌 CPU·RAM·메인보드·파워·스토리지를 포함한 실제 구축 가능 완본체 기준 (`RTX 4090`, `RTX 5090`, `Radeon AI PRO R9700`, `Radeon PRO W7900`, `Mac Studio M3 Ultra 96GB/256GB`, `RTX PRO 6000 Blackwell 96GB`, `A100 80GB`, `H200 141GB`~`8× H200 HGX`)
- **전력 PUE & 시스템 기본 전력 반영**: GPU TDP + 서버 기본 전력(`+150W~300W`) × `PUE(기본 1.25)` × 산업용 전기요금(기본 `165원/kWh`)
- **Dense vs MoE 아키텍처 구분**: MoE 모델 선택 시 전체 가중치는 VRAM에 반영하되, KV 캐시 및 추론 속도(`tok/s`)는 활성 파라미터 기준으로 계산
- **RAG 컨텍스트 & API 프롬프트 캐싱**: RAG 활성화 시 검색 청크 토큰(`ragContextTokens`, 기본 `1,500`) 합산 및 API 프롬프트 캐시 할인(적중률 기반 75% 할인) 반영
- **부가세(VAT) 포함 토글 및 정확한 손익분기 계산**: `VAT 별도/포함` 즉시 전환 및 CapEx 차액 대비 월간 OpEx 절감액 기준 손익분기 개월 수 산출

### 4. 데이터 저장 및 내보내기
- **프로젝트 JSON 저장/불러오기**: 입력 조건을 로컬 파일로 보관·재사용 (서버 전송 없음)
- **비교표 CSV 다운로드**: Excel 호환 UTF-8 BOM 형식으로 4개 도입 방식 비교 결과 저장
- **인쇄 / PDF 출력**: 보고서 형식에 맞춘 인쇄 레이아웃 지원
- **OpenRouter 시세 갱신**: 최신 공개 API 모델 단가 조회 (입력한 API 키는 브라우저에 저장하지 않음)

---

## 📁 파일 구조

```text
On-Premise_LLM-TCO-Simulator/
├── index.html                    # GitHub Pages 배포용 메인 앱 (단일 파일)
├── local_llm_calculator_v2.html  # 동일 버전 백업/독립 실행 파일 (index.html과 항상 같게 유지)
├── docs/E2E_시나리오북.md         # E2E 시나리오(정상·예외·경계)와 결함 조치 기록
├── tests/                        # jsdom E2E 하네스, 결과 판정, 시나리오 북 생성기
├── .agents/skills/e2e-playbook/  # E2E 점검·플레이북 스킬(앱 프로필: references/llm-tco-simulator.md)
├── .github/workflows/e2e.yml     # PR·main 푸시 E2E + 배포 후 스모크
└── README.md
```

---

## ✅ E2E 테스트

```bash
# 저장소 밖 빈 폴더에 jsdom 설치 (한 번만)
npm install --prefix /tmp/harness jsdom@24.1.3
# 시나리오 실행 → 판정 → 시나리오 북 다시 만들기
NODE_PATH=/tmp/harness/node_modules node tests/e2e-harness.js index.html > /tmp/result.json
node tests/check-results.js /tmp/result.json
node tests/make-scenario-book.js /tmp/result.json > docs/E2E_시나리오북.md
# index.html을 고쳤으면 사본도 맞춤
cp index.html local_llm_calculator_v2.html
```

---

## 🛠 로컬 실행 방법

별도의 빌드나 패키지 설치 없이 HTML 파일을 브라우저로 바로 열거나, 간단한 정적 서버로 실행할 수 있습니다.

```bash
git clone https://github.com/greeme99/On-Premise_LLM-TCO-Simulator.git
cd On-Premise_LLM-TCO-Simulator
python3 -m http.server 8765
# 브라우저에서 http://localhost:8765/index.html 접속
```

---

## ⚠️ 유의사항

본 시뮬레이터는 2026년 12월 시장 시세와 일반화된 산식을 사용한 **초기 의사결정용 추정기**입니다. 실제 도입 전 공급사 공식 견적, 모델별 원문 라이선스·보안 규정 검토 및 업무 데이터 기반 PoC 벤치마크를 권장합니다.
