// On-Premise LLM TCO Simulator E2E 시나리오 하네스 (jsdom)
// 시나리오 북(docs/E2E_시나리오북.md)의 시나리오를 앱의 실제 화면·함수로 다시 실행한다.
// 실행: 저장소 밖 빈 폴더에서 `npm i jsdom@24.1.3` 후
//       NODE_PATH=<그 폴더>/node_modules node tests/e2e-harness.js index.html [--smoke] > result.json
// 결과: {results:[{id,kind,title,expected,actual,status,smoke}], errors:[]} JSON.
// --smoke: 배포 후 스모크(@smoke 표시 시나리오만). 운영 사이트에서 받은 index.html로 실행한다.
// 한계: 실제 레이아웃·차트 모양·인쇄 미리보기는 흉내만 낸다(브라우저에서 따로 확인).
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const file = process.argv[2];
const smokeOnly = process.argv.includes('--smoke');
const html = fs.readFileSync(file, 'utf8');
const results = [];
const errors = [];

function boot(opts = {}) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e.message || e)));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, url: 'https://example.test/On-Premise_LLM-TCO-Simulator/' + (opts.hash || ''),
    beforeParse(w) {
      // jsdom에 없는 브라우저 API 흉내
      if (!w.structuredClone) w.structuredClone = v => w.JSON.parse(w.JSON.stringify(v));
      w.scrollTo = () => {};
      w.print = () => { w.printed = (w.printed || 0) + 1; };
      w.URL.createObjectURL = () => 'blob:fake';
      w.URL.revokeObjectURL = () => {};
      w.confirms = [];
      w.confirm = m => { w.confirms.push(m); return w.confirmAnswer !== false; };
      w.fetch = opts.fetch || (() => Promise.reject(new Error('network down')));
    },
  });
  const w = dom.window;
  w.downloads = [];
  w.eval(`download = function(name, text, type){ window.downloads.push({name, text, type}); }`);
  return w;
}

const $ = (w, sel) => w.document.querySelector(sel);
const $$ = (w, sel) => [...w.document.querySelectorAll(sel)];
const txt = (w, sel) => ($(w, sel)?.textContent || '').replace(/\s+/g, ' ').trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const A = w => w.__LLM_CALC__;
// 계산 함수가 예외를 던져도(결함) 하네스는 이어서 돈다. 실패 값은 기대와 달라 Fail로 기록된다.
const safe = (f, fb) => { try { return f(); } catch (e) { errors.push(`계산 오류: ${e.message}`); return fb; } };
const snap = w => ({
  c: safe(() => A(w).costs(), { trajectory: [], hw: {} }),
  r: safe(() => A(w).recommendations(), { excluded: {}, reasons: {}, scores: {}, recommended: '(오류)' }),
  v: safe(() => A(w).vram(), {}), wl: safe(() => A(w).workload(), {}), s: A(w).getState(),
});
const man = v => `${Math.round(v).toLocaleString('ko-KR')}만원`;
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

// 사람이 칸에 입력하듯: 포커스 → 값 → input 이벤트 (commit이면 change·blur까지)
function type(w, el, value, commit = false) {
  if (typeof el === 'string') el = $(w, el);
  el.focus();
  el.value = String(value);
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
  if (commit) { el.dispatchEvent(new w.Event('change', { bubbles: true })); el.blur(); }
  return el;
}
function check(w, el, on) {
  if (typeof el === 'string') el = $(w, el);
  el.checked = on;
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
  el.dispatchEvent(new w.Event('change', { bubbles: true }));
}
function choose(w, el, value) {
  if (typeof el === 'string') el = $(w, el);
  el.value = String(value);
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
  el.dispatchEvent(new w.Event('change', { bubbles: true }));
}
function nav(w, view) { $(w, `.nav-item[data-view="${view}"]`).click(); }
const visibleView = w => $$(w, '.view').filter(v => !v.hidden).map(v => v.id).join(',');
async function loadFile(w, mode, name, text) {
  const input = $(w, '#fileInput');
  const f = new w.File([text], name, { type: 'application/json' });
  if (!f.text) f.text = () => Promise.resolve(text);
  Object.defineProperty(input, 'files', { value: [f], configurable: true });
  $(w, mode === 'catalog' ? '#importCatalog' : '#loadBtn').click();
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(30);
}

function rec(id, kind, title, expected, actual, pass, opts = {}) {
  if (smokeOnly && !opts.smoke) return;
  results.push({ id, kind, title, expected, actual: String(actual), status: pass ? 'Pass' : 'Fail', smoke: !!opts.smoke, screen: opts.screen || '' });
}

(async () => {
  // ───────── 정상 흐름 ─────────
  let w = boot();
  let S = snap(w);
  const navCount = $$(w, '.nav-item[data-view]').length;
  rec('N-01', '정상', '첫 화면(대시보드) 표시', '대시보드만 보임, KPI 4개, 메뉴 6개 이상, 스크립트 오류 없음',
    `보이는 화면=${visibleView(w)}, KPI=${$$(w, '#resultsContent .kpi-card').length}, 메뉴=${navCount}, 오류=${errors.length}`,
    visibleView(w) === 'resultsView' && $$(w, '#resultsContent .kpi-card').length === 4 && navCount >= 6 && errors.length === 0, { smoke: true });

  const expIn = 35 * 25 * 22 * (1800 + 1500), expOut = 35 * 25 * 22 * 500;
  rec('N-02', '정상', '월 토큰량 산식(기본값)', `입력 35명×25건×22일×(1,800+RAG 1,500)=${expIn.toLocaleString()}, 출력 ${expOut.toLocaleString()}`,
    `입력 ${S.wl.input.toLocaleString()}, 출력 ${S.wl.output.toLocaleString()}, 사이드 "${txt(w, '#sideTokens')}"`,
    S.wl.input === expIn && S.wl.output === expOut && txt(w, '#sideTokens').includes('/'), { smoke: true });

  const expV = (24 * 4 / 8 * 1.08 + 24 * (32768 / 8192) * 6 * 0.02 + 2) * 1.15;
  rec('N-03', '정상', 'VRAM 산식(24B·4bit·32K·동시 6명)', `(가중치 12.96 + KV 11.52 + 런타임 2) × 1.15 = ${expV.toFixed(2)}GB, 퍼널·사이드 표시 일치`,
    `${S.v.total.toFixed(2)}GB, 사이드 "${txt(w, '#sideVram')}"`,
    near(S.v.total, expV) && txt(w, '#sideVram') === `${S.v.total.toFixed(1)} GB` && txt(w, '#resultsContent').includes(`${S.v.total.toFixed(1)} GB`));

  // 상용 API 3년 TCO 독립 재계산 (GPT-4.1 Mini, 캐시 30%×75% 할인, 텍스트만)
  const apiMonthly = ((expIn / 1e6) * 0.4 * (1 - 0.3 * 0.75) + (expOut / 1e6) * 1.6) * 1350 / 10000;
  const expApi = 350 + apiMonthly * 36 + 300 * 3;
  rec('N-04', '정상', '상용 API 3년 TCO 재계산', `설치 350 + 월 ${apiMonthly.toFixed(2)}만원×36 + 운영 300×3 = ${expApi.toFixed(1)}만원(${S.c.api.name})`,
    `${S.c.apiTco.toFixed(1)}만원, API 후보 ${S.c.api.name}`, near(S.c.apiTco, expApi, 0.05) && S.c.api.name === 'GPT-4.1 Mini', { smoke: true });

  const donutCenter = txt(w, '.donut-center strong');
  rec('N-05', '정상', '비용 구성비 도넛 합계 = 온프레미스 TCO', man(S.c.onprem), donutCenter, donutCenter === man(S.c.onprem));

  nav(w, 'quickView');
  type(w, '#activeUsers', 70, true);
  let S2 = snap(w);
  rec('N-06', '정상', '조건 입력 → 실시간 재계산', `일 활성 70명 → 입력 토큰 2배(${(expIn * 2).toLocaleString()})`,
    `${S2.wl.input.toLocaleString()}, 사이드 "${txt(w, '#sideTokens')}"`, S2.wl.input === expIn * 2 && txt(w, '#sideTokens') !== '');

  w = boot();
  nav(w, 'quickView');
  check(w, '[data-path="security.noExternalTransfer"]', true);
  S = snap(w);
  const exCount = (txt(w, '#resultsContent').match(/보안 제외/g) || []).length;
  rec('N-07', '정상', '외부 전송 금지 → 외부 처리 대안 제외', 'API·클라우드·하이브리드 보안 제외, 1순위 온프레미스, 알림 배지 ≥3',
    `제외=${Object.keys(S.r.excluded).filter(k => S.r.excluded[k]).join('/')}, 1순위=${S.r.recommended}, 표 "보안 제외" ${exCount}개, 배지 ${txt(w, '#alertBadge')}`,
    S.r.excluded.api && S.r.excluded.cloud && S.r.excluded.hybrid && S.r.recommended === 'onprem' && exCount === 3 && +txt(w, '#alertBadge') >= 3, { smoke: true });

  w = boot();
  const hw0 = snap(w).c.hwPrice;
  check(w, '[data-path="finance.includeVat"]', true);
  S = snap(w);
  rec('N-08', '정상', 'VAT 포함 전환', 'HW·API 설치비 ×1.1, 상단 "VAT 포함"',
    `HW ${hw0}→${S.c.hwPrice.toFixed(1)}, API 설치 ${S.c.apiSetup.toFixed(1)}, 상단 "${txt(w, '#topFxSummary')}"`,
    near(S.c.hwPrice, hw0 * 1.1) && near(S.c.apiSetup, 385) && txt(w, '#topFxSummary').includes('VAT 포함'));

  w = boot();
  choose(w, '#dashYearsSelect', '5');
  const t5 = snap(w).c.trajectory.length;
  const quickYears = $(w, '#q-model [data-path="finance.years"]').value;
  choose(w, '#dashYearsSelect', '1');
  rec('N-09', '정상', '분석 기간 1·5년 전환', '5년 61점·1년 13점 누적 추이, 조건 입력의 분석 기간도 같이 바뀜',
    `5년 ${t5}점(조건 입력 ${quickYears}년), 1년 ${snap(w).c.trajectory.length}점, KPI "${txt(w, '.kpi-label')}"`,
    t5 === 61 && quickYears === '5' && snap(w).c.trajectory.length === 13 && txt(w, '.kpi-label').includes('1년'));

  w = boot();
  $(w, '[data-chartmode="bar"]').click();
  S = snap(w);
  const barVals = $$(w, '.bar-list .bar-val').slice(0, 4).map(e => e.textContent.trim());
  rec('N-10', '정상', '차트 "방식 비교" 전환', '막대 4개, 값 = 각 방식 TCO',
    barVals.join(' / '), barVals.length === 4 && barVals[0] === man(S.c.onprem) && barVals[3] === man(S.c.apiTco));

  w = boot();
  const d0 = snap(w);
  choose(w, '#q-model [data-path="modelPrefs.architecture"]', 'moe');
  S = snap(w);
  rec('N-11', '정상', 'MoE 구조 선택', 'KV 캐시 감소, 같은 HW 기준 속도 증가',
    `KV ${d0.v.kv.toFixed(2)}→${S.v.kv.toFixed(2)}GB, ${d0.c.hw.name} ${d0.c.tokPerSec}→${w.eval(`estimateTokPerSec(hardware.find(h=>h.name===${JSON.stringify(d0.c.hw.name)}))`)} tok/s`,
    S.v.kv < d0.v.kv && w.eval(`estimateTokPerSec(hardware.find(h=>h.name===${JSON.stringify(d0.c.hw.name)}))`) > d0.c.tokPerSec);

  w = boot();
  nav(w, 'wizardView');
  for (let i = 0; i < 5; i++) $(w, '#wizardNext').click();
  const lastLabel = txt(w, '#wizardNext');
  const finalText = txt(w, '#wizardCard');
  $(w, '#wizardNext').click();
  rec('N-12', '정상', '가이드 진단 6단계 완료 → 대시보드', '6/6, 마지막 버튼 "대시보드 결과 보기", 완료 카드에 1순위, 누르면 대시보드',
    `${txt(w, '#wizardCount')}, 버튼 "${lastLabel}", 카드 "${finalText.slice(0, 40)}…", 이동=${visibleView(w)}`,
    lastLabel === '대시보드 결과 보기' && finalText.includes('현재 1순위') && visibleView(w) === 'resultsView');

  w = boot();
  S = snap(w);
  nav(w, 'catalogView');
  const hwIdx = w.eval(`hardware.findIndex(h=>h.name===${JSON.stringify(S.c.hw.name)})`);
  type(w, `[data-hw="${hwIdx}"][data-key="priceMan"]`, S.c.hw.priceMan - 100, true);
  S2 = snap(w);
  rec('N-13', '정상', 'HW 시세 수정 → TCO 반영', `${S.c.hw.name} 100만원 인하 → 온프레미스 TCO 130만원 감소(유지보수 10%×3년 포함)`,
    `${S.c.onprem.toFixed(1)}→${S2.c.onprem.toFixed(1)} (차이 ${(S.c.onprem - S2.c.onprem).toFixed(1)})`, near(S.c.onprem - S2.c.onprem, 130, 0.05));

  w = boot();
  S = snap(w);
  nav(w, 'catalogView');
  const apiIdx = w.eval(`models.findIndex(m=>m.name==="GPT-4.1 Mini")`);
  type(w, `[data-model="${apiIdx}"][data-key="outPrice"]`, 3.2, true);
  S2 = snap(w);
  rec('N-14', '정상', 'API 단가 수정 → TCO·추천 카드 반영', '출력 단가 1.6→3.2 → API TCO 증가, 사이드 추천 카드 갱신',
    `${S.c.apiTco.toFixed(1)}→${S2.c.apiTco.toFixed(1)}, 사이드 "${txt(w, '#promoCost')}"`,
    S2.c.apiTco > S.c.apiTco && txt(w, '#promoCost') === `${S2.s.finance.years}년 ${man(({ api: S2.c.apiTco, onprem: S2.c.onprem, cloud: S2.c.cloud, hybrid: S2.c.hybrid })[S2.r.recommended])}`);

  w = boot();
  nav(w, 'quickView');
  type(w, '#activeUsers', 120, true);
  check(w, '[data-path="security.networkIsolation"]', true);
  $(w, '#saveBtn').click();
  const saved = w.downloads.at(-1);
  let w2 = boot();
  await loadFile(w2, 'project', 'local_llm_project.json', saved.text);
  rec('N-15', '정상', '프로젝트 JSON 저장 → 불러오기 왕복', '파일명 local_llm_project.json, 다시 열면 같은 TCO·추천',
    `${saved.name}, ${snap(w).c.onprem.toFixed(1)} vs ${snap(w2).c.onprem.toFixed(1)}, 1순위 ${snap(w2).r.recommended}, 안내 "${txt(w2, '#statusRegion')}"`,
    saved.name === 'local_llm_project.json' && near(snap(w).c.onprem, snap(w2).c.onprem) && snap(w2).s.organization.activeUsers === 120 && snap(w2).s.security.networkIsolation === true);

  w = boot();
  $(w, '#csvBtn').click();
  const csv = w.downloads.at(-1);
  S = snap(w);
  const csvLines = csv.text.replace(/^\ufeff/, '').split('\r\n');
  rec('N-16', '정상', '비교표 CSV 저장', 'UTF-8 BOM, 머리글+4행, TCO 값 = 화면 값',
    `${csv.name}, BOM=${csv.text.startsWith('\ufeff')}, ${csvLines.length}줄, 첫 행 ${csvLines[1]}`,
    csv.text.startsWith('\ufeff') && csvLines.length === 5 && csvLines[1].includes(`"${S.c.apiTco.toFixed(0)}"`));

  w = boot();
  $(w, '#exportCatalog').click();
  const cat = w.downloads.at(-1);
  w2 = boot();
  await loadFile(w2, 'catalog', 'local_llm_catalog.json', cat.text);
  rec('N-17', '정상', '카탈로그 JSON 내보내기 → 불러오기', 'HW 16종·모델 11종 그대로, 안내 "카탈로그를 불러왔습니다"',
    `HW ${w2.eval('hardware.length')}, 모델 ${w2.eval('models.length')}, "${txt(w2, '#catalogStatus')}"`,
    w2.eval('hardware.length') === 16 && w2.eval('models.length') === 11 && txt(w2, '#catalogStatus').includes('불러왔습니다'));

  w = boot();
  type(w, '#globalSearch', 'h200');
  const catRows = $$(w, '#hwCatalogBody tr').length;
  rec('N-18', '정상', '상단 검색으로 카탈로그 필터', '"h200" → HW 표 4행(H200 계열)', `${catRows}행`, catRows === 4);

  w = boot();
  nav(w, 'quickView');
  type(w, '#employees', 999, true);
  w.confirmAnswer = true;
  $(w, '#newBtn').click();
  rec('N-19', '정상', '입력 초기화', '확인 후 기본값(직원 100명), 대시보드로 이동',
    `직원 ${snap(w).s.organization.employees}, 화면 ${visibleView(w)}`, snap(w).s.organization.employees === 100 && visibleView(w) === 'resultsView');

  w = boot();
  nav(w, 'quickView');
  type(w, '[data-path="finance.userHardwareQuoteMan"]', 1000, true);
  S = snap(w);
  rec('N-20', '정상', '사용자 HW 견적 입력', 'HW 도입비 = 견적 1,000만원, 신뢰도 높음',
    `HW ${S.c.hwPrice}, 신뢰도 ${txt(w, '#sideConfidence')}`, S.c.hwPrice === 1000 && txt(w, '#sideConfidence') === '높음');

  w = boot();
  const v0 = snap(w).v.total;
  nav(w, 'quickView');
  check(w, '[data-set="modalities"][value="image"]', true);
  S = snap(w);
  const imgField = $(w, '.conditional[data-modality="image"]');
  rec('N-21', '정상', '이미지 모달리티 추가', '조건부 "일 이미지 건수" 표시, VRAM +4GB×1.15, API에 이미지 비용 포함',
    `필드 숨김=${imgField.hidden}, VRAM ${v0.toFixed(2)}→${S.v.total.toFixed(2)}, 월 이미지 ${S.wl.images}건`,
    !imgField.hidden && near(S.v.total - v0, 4.6) && S.wl.images === 50 * 22);

  w = boot();
  const views = ['quickView', 'wizardView', 'catalogView', 'playbookView', 'glossaryView', 'guideView', 'resultsView'];
  const navOk = views.map(v => { nav(w, v); return visibleView(w) === v && $(w, `.nav-item[data-view="${v}"]`).getAttribute('aria-selected') === 'true'; });
  rec('N-22', '정상', '왼쪽 메뉴 화면 전환', '메뉴마다 해당 화면 하나만 보이고 aria-selected=true', navOk.map((o, i) => `${views[i]}:${o ? 'OK' : 'X'}`).join(' '), navOk.every(Boolean), { smoke: true });

  // ───────── 예외 ─────────
  w = boot();
  nav(w, 'quickView');
  const au = type(w, '#activeUsers', '');
  S = snap(w);
  rec('E-01', '예외', '숫자 칸을 비우면 0으로 계산하지 않음', '이전 값(35명) 유지, 칸은 빈 채로, 입력 안내 표시',
    `상태 ${S.s.organization.activeUsers}명, 칸 "${au.value}", aria-invalid=${au.getAttribute('aria-invalid')}, 안내 "${txt(w, '#q-scale .field-msg')}"`,
    S.s.organization.activeUsers === 35 && au.value === '' && au.getAttribute('aria-invalid') === 'true' && txt(w, '#q-scale .field-msg') !== '');

  w = boot();
  nav(w, 'quickView');
  const au2 = type(w, '#activeUsers', -5);
  S = snap(w);
  au2.dispatchEvent(new w.Event('change', { bubbles: true })); au2.blur();
  rec('E-02', '예외', '음수 입력', '최솟값 1명으로 계산(토큰·TCO 음수 없음), 칸을 벗어나면 1로 표시',
    `상태 ${S.s.organization.activeUsers}, 입력 토큰 ${S.wl.input}, 칸 "${au2.value}"`,
    S.s.organization.activeUsers === 1 && S.wl.input > 0 && S.c.apiTco > 0 && au2.value === '1');

  w = boot();
  nav(w, 'quickView');
  type(w, '#concurrentUsers', 99999, true);
  S = snap(w);
  rec('E-03', '예외', '범위 초과 입력(동시 사용자 99,999)', '최대 10,000명으로 계산', `상태 ${S.s.organization.concurrentUsers}, 칸 "${$(w, '#concurrentUsers').value}"`,
    S.s.organization.concurrentUsers === 10000 && $(w, '#concurrentUsers').value === '10000');

  w = boot();
  nav(w, 'quickView');
  check(w, '[data-path="security.networkIsolation"]', true);
  type(w, '[data-path="deployment.localShare"]', 90, true);
  S = snap(w);
  rec('E-04', '예외', '망분리 필수 + 하이브리드 Local 90%', '외부 API로 10%를 보내므로 하이브리드도 보안 제외, 1순위 온프레미스',
    `하이브리드 제외=${S.r.excluded.hybrid}, 사유 "${S.r.reasons.hybrid}", 1순위 ${S.r.recommended}`,
    S.r.excluded.hybrid && S.r.recommended === 'onprem');

  w = boot();
  const bad = JSON.stringify({ modelPrefs: { priorityPreset: 'foo', parameterBillions: 24 }, performance: { contextTokens: 12345 }, finance: { years: 7 }, organization: { activeUsers: -3 }, workload: { modalities: ['text', 'smell'] } });
  errors.length = 0;
  await loadFile(w, 'project', 'bad.json', bad);
  S = snap(w);
  rec('E-05', '예외', '허용 범위 밖 값이 든 프로젝트 파일', '화면이 깨지지 않고 기본값·범위 안 값으로 바꾼 개수 안내',
    `우선순위 ${S.s.modelPrefs.priorityPreset}, 컨텍스트 ${S.s.performance.contextTokens}, 기간 ${S.s.finance.years}, 활성 ${S.s.organization.activeUsers}, 모달 ${S.s.workload.modalities}, 안내 "${txt(w, '#statusRegion')}", 오류 ${errors.length}`,
    errors.length === 0 && S.s.modelPrefs.priorityPreset === 'balanced' && S.s.performance.contextTokens === 32768 && S.s.finance.years === 3 && S.s.organization.activeUsers === 1 && S.s.workload.modalities.join() === 'text' && /바꿨습니다/.test(txt(w, '#statusRegion')) && $$(w, '#resultsContent .kpi-card').length === 4);

  w = boot();
  errors.length = 0;
  const hwBefore = w.eval('hardware.length');
  await loadFile(w, 'catalog', 'cat.json', JSON.stringify({ models: [], hardware: [] }));
  const msgEmpty = txt(w, '#catalogStatus');
  await loadFile(w, 'catalog', 'cat2.json', JSON.stringify({ models: w.eval('JSON.parse(JSON.stringify(models))'), hardware: [{ platform: 'nvidia', name: 'X', vram: 'big', power: 1, priceMan: 1, ram: 1, factor: 1 }] }));
  const msgRow = txt(w, '#catalogStatus');
  rec('E-06', '예외', '형식이 틀린 카탈로그 파일', '거부하고 기존 카탈로그 유지, 문제 행 번호 안내, 화면 오류 없음',
    `HW ${hwBefore}→${w.eval('hardware.length')}, 빈 파일 "${msgEmpty}", 행 오류 "${msgRow}", 오류 ${errors.length}`,
    w.eval('hardware.length') === hwBefore && /불러오기 실패/.test(msgEmpty) && /1번째 행/.test(msgRow) && errors.length === 0);

  w = boot();
  await loadFile(w, 'project', 'notjson.json', 'hello');
  rec('E-07', '예외', 'JSON이 아닌 파일 불러오기', '"불러오기 실패" 안내, 입력값 그대로', `"${txt(w, '#statusRegion')}", 활성 ${snap(w).s.organization.activeUsers}`,
    /불러오기 실패/.test(txt(w, '#statusRegion')) && snap(w).s.organization.activeUsers === 35);

  w = boot();
  nav(w, 'quickView');
  type(w, '[data-path="finance.userHardwareQuoteMan"]', 1000, true);
  S = snap(w);
  const priceCells = $$(w, '#resultsContent .row-tables table')[0];
  const quoteRows = $$(w, '#resultsContent .row-tables tbody')[0].textContent.match(/1,000만원/g) || [];
  rec('E-08', '예외', '사용자 HW 견적이 TOP 5 모든 행에 복사되지 않음', `선택 HW(${S.c.hw.name}) 행에만 1,000만원·"사용자 견적"`,
    `1,000만원 표시 ${quoteRows.length}행`, priceCells && quoteRows.length === 1 && txt(w, '#resultsContent .row-tables').includes('사용자 견적'));

  w = boot();
  nav(w, 'catalogView');
  $(w, '#openRouterKey').value = 'sk-test';
  w.confirmAnswer = true;
  $(w, '#refreshModels').click();
  await sleep(30);
  rec('E-09', '예외', 'OpenRouter 시세 갱신 실패(네트워크 끊김)', '실패 안내, 내장 모델 11종 유지, API 키 칸 비움',
    `"${txt(w, '#catalogStatus')}", 모델 ${w.eval('models.length')}, 키 칸 "${$(w, '#openRouterKey').value}"`,
    /갱신 실패/.test(txt(w, '#catalogStatus')) && w.eval('models.length') === 11 && $(w, '#openRouterKey').value === '');

  w = boot();
  const sc = w.eval(`safeCsv("=1+1")`);
  rec('E-10', '예외', 'CSV 수식 주입 방지', `=1+1 → "'=1+1"`, sc, sc === `"'=1+1"`);

  w = boot();
  nav(w, 'wizardView');
  $(w, '#wizardNext').click();
  const wi = $(w, '[data-wpath="organization.activeUsers"]');
  type(w, wi, 12);
  rec('E-11', '예외', '가이드 진단 숫자 칸 입력 중 포커스 유지', '한 글자 입력 뒤에도 같은 칸이 남아 이어서 입력 가능, 요약은 갱신',
    `같은 칸 유지=${wi.isConnected}, 요약 "${txt(w, '#wizardSummary')}"`, wi.isConnected && txt(w, '#wizardSummary').includes('활성 12명'));

  w = boot();
  nav(w, 'catalogView');
  const pi = type(w, '[data-hw="3"][data-key="priceMan"]', 500);
  rec('E-12', '예외', '시세 표 가격 입력 중 포커스 유지', '입력 뒤에도 같은 칸 유지, 대시보드 값 갱신',
    `같은 칸 유지=${pi.isConnected}, RTX 4090 시세 ${w.eval('hardware[3].priceMan')}`, pi.isConnected && w.eval('hardware[3].priceMan') === 500);

  w = boot();
  const latOpts = $$(w, '[data-path="performance.latencyTarget"] option').map(o => o.textContent);
  const thr = ['fast', 'normal', 'relaxed'].map(t => { w.eval(`state.performance.latencyTarget=${JSON.stringify(t)}`); return [39, 40, 17, 18, 7, 8].filter(x => w.eval(`meetsLatency(${x})`)).join(','); });
  rec('E-13', '예외', '속도 목표 문구 = 실제 판정 기준', '빠름 40+ / 일반 18+ / 여유 8+ (문구·판정·설명서 일치)',
    `문구 ${latOpts.join(' | ')}; 판정 통과값 ${thr.join(' | ')}`,
    /40\+/.test(latOpts[0]) && /18\+/.test(latOpts[1]) && /8\+/.test(latOpts[2]) && thr[0] === '40' && thr[1] === '39,40,18' && thr[2] === '39,40,17,18,8');

  w = boot();
  rec('E-14', '예외', '적합도 점수 칩에 우선순위를 한국어로 표시', '"균형형"', txt(w, '.row-charts-sec .chip-btn'), txt(w, '.row-charts-sec .chip-btn') === '균형형');

  w = boot();
  S = snap(w);
  rec('E-15', '예외', '텍스트만 선택하면 이미지·음성·영상 API 비용 0', '월 이미지·음성·영상 0 (기본 입력값 50건·60분·30분이 있어도)',
    `이미지 ${S.wl.images}, 음성 ${S.wl.audio}, 영상 ${S.wl.video}`, S.wl.images === 0 && S.wl.audio === 0 && S.wl.video === 0);

  w = boot();
  $(w, '#openRouterKey').value = 'sk-secret';
  $(w, '#saveBtn').click();
  rec('E-16', '예외', '프로젝트 저장 파일에 API 키 없음', '저장 JSON에 키 문자열 없음', `포함=${w.downloads.at(-1).text.includes('sk-secret')}`, !w.downloads.at(-1).text.includes('sk-secret'));

  const lv = {};
  for (const level of ['internal', 'confidential', 'personal']) {
    w = boot();
    choose(w, '#q-security [data-path="security.dataLevel"]', level);
    lv[level] = snap(w).r.scores.onprem;
  }
  rec('E-17', '예외', '민감 개인정보도 기밀과 같은 온프레미스 보정', '사내 한정 대비 영업비밀/기밀 +7, 민감 개인정보 +7',
    `사내 ${lv.internal.toFixed(1)}, 기밀 ${lv.confidential.toFixed(1)}, 민감 개인정보 ${lv.personal.toFixed(1)}`,
    near(lv.confidential - lv.internal, 7) && near(lv.personal - lv.internal, 7), { screen: '조건 입력 > 04 · 데이터 민감도' });

  // ───────── 경계 ─────────
  w = boot();
  nav(w, 'quickView');
  choose(w, '#q-model [data-path="modelPrefs.parameterBillions"]', '400');
  choose(w, '#q-model [data-path="modelPrefs.quantization"]', '16');
  S = snap(w);
  rec('B-01', '경계', 'VRAM이 모든 HW를 넘는 경우(400B·16bit)', 'VRAM 부족 경고, 가장 큰 HW(8× H200 1.1TB)로 가정, KPI에 "VRAM 부족"',
    `권장 ${S.v.total.toFixed(0)}GB, HW ${S.c.hw.name}, 경고=${!!$(w, '#vramShortNotice')}, KPI "${txt(w, '.kpi-card:nth-child(3) .kpi-sub')}"`,
    S.c.vramShort === true && /8× H200/.test(S.c.hw.name) && !!$(w, '#vramShortNotice') && /VRAM 부족/.test(txt(w, '.kpi-card:nth-child(3)')));

  w = boot();
  S = snap(w);
  const fits = w.eval(`eligibleHw(vram()).filter(h=>h.platform!=="cloud").map(h=>({n:h.name,p:h.priceMan,t:estimateTokPerSec(h)}))`);
  const cheapestFast = fits.find(h => h.t >= 18);
  rec('B-02', '경계', '최적 HW = 속도 목표(일반 18+)를 만족하는 최저가', `${cheapestFast.n} (${cheapestFast.t} tok/s, ${cheapestFast.p}만원)`,
    `${S.c.hw.name} ${S.c.tokPerSec} tok/s (최저가 후보 ${fits[0].n} ${fits[0].t} tok/s)`, S.c.hw.name === cheapestFast.n, { smoke: true });

  w = boot();
  nav(w, 'quickView');
  type(w, '#activeUsers', 2000, true);
  type(w, '#requests', 60, true);
  S = snap(w);
  const apiMon = S.c.apiMonthly + S.c.apiAnnualOps / 12, opMon = S.c.onpremAnnualOpex / 12;
  const expBe = Math.ceil(Math.max(0, S.c.onpremCapex - S.c.apiSetup) / (apiMon - opMon));
  rec('B-03', '경계', '손익분기 개월(대량 사용)', `${expBe}개월 차 손익분기 (CapEx 차액 ÷ 월 절감액)`, S.c.breakevenText, S.c.breakevenText === `${expBe}개월 차 손익분기`);

  w = boot();
  nav(w, 'quickView');
  type(w, '[data-path="deployment.localShare"]', 20, true);
  const h20 = snap(w).c.hybrid;
  type(w, '[data-path="deployment.localShare"]', 90, true);
  const h90 = snap(w).c.hybrid;
  rec('B-04', '경계', 'Local 처리 비율 20%↔90%', 'Local 비율이 높을수록 하이브리드 TCO 감소, 라벨 90%', `20% ${h20.toFixed(0)} → 90% ${h90.toFixed(0)}, 라벨 ${txt(w, '#localShareOut')}`,
    h90 < h20 && txt(w, '#localShareOut') === '90%');

  w = boot();
  nav(w, 'quickView');
  type(w, '#concurrentUsers', 2, true);
  const eng2 = txt(w, '#resultsContent .panel-head .pill.info');
  type(w, '#concurrentUsers', 3, true);
  const eng3 = txt(w, '#resultsContent .panel-head .pill.info');
  rec('B-05', '경계', '서빙 엔진 경계(동시 2↔3명)', '2명 Ollama / llama.cpp, 3명 vLLM / SGLang', `${eng2} → ${eng3}`, eng2 === 'Ollama / llama.cpp' && eng3 === 'vLLM / SGLang');

  w = boot();
  nav(w, 'quickView');
  const el0 = snap(w).c.electricity;
  choose(w, '#q-performance [data-path="performance.availability"]', 'always');
  S = snap(w);
  rec('B-06', '경계', '24×7 상시 가동', '월 가동일 30일, 전력비 = 업무시간(2,000h) 대비 8,760/2,000배',
    `가동일 ${S.s.workload.workingDaysMonth}, 칸 ${$(w, '#workingDays').value}, 전력 ${el0.toFixed(1)}→${S.c.electricity.toFixed(1)}`,
    S.s.workload.workingDaysMonth === 30 && $(w, '#workingDays').value === '30' && near(S.c.electricity / el0, 8760 / 2000, 0.001));

  w = boot();
  nav(w, 'quickView');
  type(w, '#cacheRate', 95, true);
  rec('B-07', '경계', '프롬프트 캐시 적중률 상한', '95 입력 → 90%로 계산', `상태 ${snap(w).s.finance.promptCacheHitRate}, 칸 ${$(w, '#cacheRate').value}`,
    snap(w).s.finance.promptCacheHitRate === 90 && $(w, '#cacheRate').value === '90');

  const wa = boot(), wb = boot();
  const sa = snap(wa), sb = snap(wb);
  rec('B-08', '경계', '같은 입력은 같은 결과(재현성)', '두 번 열어도 TCO·추천·VRAM 동일',
    `${sa.c.onprem.toFixed(2)}/${sb.c.onprem.toFixed(2)}, ${sa.r.recommended}/${sb.r.recommended}`,
    sa.c.onprem === sb.c.onprem && sa.c.apiTco === sb.c.apiTco && sa.r.recommended === sb.r.recommended && sa.v.total === sb.v.total);

  w = boot();
  nav(w, 'quickView');
  choose(w, '#q-performance [data-path="performance.contextTokens"]', '131072');
  const candText = txt(w, '#resultsContent');
  rec('B-09', '경계', '컨텍스트 128K → 32K 모델 후보 제외', 'Qwen3 8B/14B·Mistral(32K) 대신 128K 지원 모델만', candText.match(/추천 오픈웨이트 모델.*?(?=참고 출처)/)?.[0].slice(0, 120) || '',
    !/Mistral Small 3\.2 24B/.test(candText) && /Qwen3 30B-A3B/.test(candText));

  const twin = path.join(path.dirname(file), 'local_llm_calculator_v2.html');
  if (!smokeOnly && fs.existsSync(twin)) {
    const same = fs.readFileSync(twin, 'utf8') === html;
    rec('B-10', '경계', '사본 local_llm_calculator_v2.html = index.html', '두 파일 내용 동일', same ? '동일' : '다름', same);
  }

  // 920px 이하: 메뉴 줄이 길어도 화면이 가로로 넘치지 않게(그리드 칸 최소 폭 0)
  const css = [...html.matchAll(/@media\(max-width:920px\)\{([\s\S]*?)\n\}/g)].map(m => m[1]).join('\n');
  rec('B-13', '경계', '좁은 화면(920px 이하) 가로 넘침 방지', 'app-shell 1열을 minmax(0,1fr)로, 사이드바·본문 min-width 0',
    css.includes('minmax(0,1fr)') && /\.sidebar,\.main-area\{min-width:0\}/.test(css) ? '규칙 있음' : '규칙 없음',
    css.includes('grid-template-columns:minmax(0,1fr)') && /\.sidebar,\.main-area\{min-width:0\}/.test(css), { screen: 'CSS 반응형' });

  w = boot();
  nav(w, 'quickView');
  const sb0 = snap(w).c.setupBase;
  check(w, '[data-path="deployment.rag"]', false);
  S = snap(w);
  rec('B-11', '경계', 'RAG 끄기', 'RAG 추가 토큰 0, 구축비 650→400만원', `RAG ${S.wl.ragExtra}, 구축비 ${sb0}→${S.c.setupBase}`, S.wl.ragExtra === 0 && sb0 === 650 && S.c.setupBase === 400);

  w = boot();
  nav(w, 'quickView');
  choose(w, '#q-model [data-path="modelPrefs.platform"]', 'apple');
  choose(w, '#q-model [data-path="modelPrefs.parameterBillions"]', '235');
  choose(w, '#q-model [data-path="modelPrefs.quantization"]', '8');
  S = snap(w);
  rec('B-12', '경계', 'Apple 선택 + 담을 수 없는 모델(235B·8bit)', 'Apple 안에서 가장 큰 Mac Studio 256GB로 가정, VRAM 부족 경고',
    `권장 ${S.v.total.toFixed(0)}GB, HW ${S.c.hw.name}, 부족=${S.c.vramShort}`, S.c.vramShort && S.c.hw.name === 'Mac Studio M3 Ultra 256GB');


  w = boot();
  const tip0 = $(w, '#chartTooltip');
  const top0 = parseFloat(tip0.style.top);
  const hover = i => { const r = $(w, `#chartHitGroup rect[data-m="${i}"]`); r.dispatchEvent(new w.MouseEvent('mousemove', { bubbles: true })); return $(w, '#chartTooltip'); };
  const lastIdx = snap(w).c.trajectory.length - 1;
  const tL = hover(0).style.transform, tR = hover(lastIdx).style.transform;
  rec('B-14', '경계', '누적 추이 말풍선이 머리글·차트 밖과 겹치지 않음', '점이 위쪽(45% 위)이면 말풍선을 점 아래로, 왼쪽·오른쪽 끝에서는 안쪽으로 붙임',
    `처음 위치 top ${top0}% → ${tip0.dataset.place}, 0개월 ${tL}, ${lastIdx}개월 ${tR}`,
    (top0 < 45 ? tip0.dataset.place === 'below' : tip0.dataset.place === 'above') && /^translate\(0%/.test(tL) && /^translate\(-100%/.test(tR), { screen: '대시보드 > 누적 TCO 추이' });

  w = boot();
  const cp0 = snap(w).c.cloudPlan, cm0 = snap(w).c.cloudMonthly;
  nav(w, 'quickView');
  type(w, '#concurrentUsers', 40, true);
  S = snap(w);
  rec('B-15', '경계', '클라우드 GPU 대수: 동시 사용자 6→40명', '기본 1대 → 속도 목표(18 tok/s)를 맞추려 2대, 월 GPU 비용 2배, 비교표에 "2대"',
    `기본 ${cp0.n}대(${cp0.tokPerSec} tok/s) → ${S.c.cloudPlan.n}대(${S.c.cloudPlan.tokPerSec} tok/s, ${S.c.cloudPlan.reason}), 월 ${cm0.toFixed(1)}→${S.c.cloudMonthly.toFixed(1)}만원, 표 "${txt(w, '#resultsContent .row-tables tbody tr:nth-child(3) .small')}"`,
    cp0.n === 1 && S.c.cloudPlan.n === 2 && S.c.cloudPlan.reason === '속도 목표' && near(S.c.cloudMonthly, cm0 * 2) && txt(w, '#resultsContent .row-tables').includes('2대'), { screen: '대시보드 > TCO 비교표' });

  w = boot();
  w.eval(`state = validateProject(deepMerge(structuredClone(defaults), {organization:{employees:3000, activeUsers:1500, concurrentUsers:40}, workload:{requestsPerUserDay:40}, modelPrefs:{parameterBillions:32, architecture:"moe"}})); renderAll();`);
  const cpT = snap(w).c.cloudPlan;
  w.eval(`state = validateProject(deepMerge(structuredClone(defaults), {modelPrefs:{parameterBillions:400, quantization:16}})); renderAll();`);
  const cpV = snap(w).c.cloudPlan;
  rec('B-16', '경계', '클라우드 GPU 대수: 월 토큰량·VRAM 기준', '월 출력 토큰 3억8천만 개(PB1-05) → 2대, 400B·16bit(1,333.6GB) → VRAM만으로 10대 이상(1대 3 tok/s라 속도 목표 미달 표시, 속도 때문에 32대까지 늘리지 않음)',
    `PB1-05 ${cpT.n}대(${cpT.reason}), 400B ${cpV.n}대(${cpV.reason})`,
    cpT.n === 2 && cpT.reason === '월 출력 토큰' && cpV.n >= 10 && cpV.n < 32 && /미달/.test(cpV.reason), { screen: '대시보드 > TCO 비교표' });

  // ───────── 플레이북·사용설명서 ─────────
  const VIEW_IDS = () => $$(w, '.view').map(v => v.id);
  w = boot();
  nav(w, 'playbookView');
  const cards = $$(w, '#pbGrid .pb-card');
  rec('G-01', '플레이북', '플레이북 메뉴 열기', 'Playbook-01 카드 8개, 카드마다 "데모 열기", 참고 자료 링크',
    `화면 ${visibleView(w)}, 카드 ${cards.length}, 데모 버튼 ${$$(w, '#pbGrid [data-pb-open]').length}, 출처 ${$$(w, '#pbSources a').length}, 배지 ${txt(w, '#navPbCount')}`,
    visibleView(w) === 'playbookView' && cards.length === 8 && $$(w, '#pbGrid [data-pb-open]').length === 8 && $$(w, '#pbSources a').length >= 3 && txt(w, '#navPbCount') === '8',
    { smoke: true, screen: '왼쪽 메뉴 > 플레이북' });

  const pbs = A(w).playbooks(), topics = A(w).manualTopics();
  const allPaths = [...pbs.flatMap(b => b.cases.flatMap(c => c.path)), ...topics.flatMap(t => t.path)];
  const viewIds = VIEW_IDS();
  const badGo = allPaths.filter(p => !viewIds.includes(p.go));
  const domGo = [...$$(w, '#pbGrid [data-go]'), ...$$(w, '#manualGrid [data-go]')].map(b => b.dataset.go).filter(g => !viewIds.includes(g));
  rec('G-02', '플레이북', '메뉴 경로 링크 검증', '레지스트리·화면의 모든 경로 링크가 실제 화면(view)으로 이어짐',
    `경로 ${allPaths.length}개, 없는 화면 ${badGo.length + domGo.length}개${badGo.length ? ` (${badGo.map(p => p.go).join(',')})` : ''}`, badGo.length === 0 && domGo.length === 0 && allPaths.length > 0,
    { screen: '플레이북·사용설명서 경로' });

  const ids = [...pbs.flatMap(b => b.cases.map(c => c.id)), ...topics.map(t => t.id)];
  rec('G-03', '플레이북', '사례·주제 ID 전역 유일', 'PB1-01~08, M-01~07 중복 없음', `${ids.length}개, 고유 ${new Set(ids).size}개`, ids.length === new Set(ids).size && ids.length === 15,
    { screen: '레지스트리' });

  nav(w, 'guideView');
  const mt = $$(w, '#manualGrid .manual-topic');
  const mtOk = mt.every(t => t.querySelector('h3') && t.querySelector('.manual-path button') && t.querySelectorAll('ol li').length >= 1);
  const catBtn = $$(w, '#manualGrid .manual-path button').filter(b => b.dataset.go === 'catalogView')[0];
  if (catBtn) catBtn.click();
  rec('G-04', '플레이북', '사용설명서 화면별 사용법 7주제', '주제마다 목적·메뉴 경로·사용법·용어, 경로 버튼으로 해당 화면 이동',
    `주제 ${mt.length}개, 형식 ${mtOk ? 'OK' : '누락'}, "HW·모델 시세" 경로 클릭 → ${visibleView(w)}`, mt.length === 7 && mtOk && visibleView(w) === 'catalogView',
    { screen: '사용자 설명서 > 화면별 사용법' });

  w = boot();
  nav(w, 'quickView');
  type(w, '#activeUsers', 77, true);
  nav(w, 'playbookView');
  w.confirmAnswer = false;
  $(w, '[data-pb-open="PB1-02"]').click();
  const keep = snap(w).s.organization.activeUsers === 77 && visibleView(w) === 'playbookView' && w.confirms.length === 1;
  w.confirmAnswer = true;
  $(w, '[data-pb-open="PB1-02"]').click();
  rec('G-05', '플레이북', '입력한 조건이 있을 때 데모 열기', '바꿀지 먼저 묻고, 취소하면 입력·화면 그대로, 확인하면 데모 조건 적용',
    `취소 후 유지=${keep}, 확인 후 활성 ${snap(w).s.organization.activeUsers}명·망분리 ${snap(w).s.security.networkIsolation}, 화면 ${visibleView(w)}`,
    keep && snap(w).s.organization.activeUsers === 35 && snap(w).s.security.networkIsolation === true && visibleView(w) === 'resultsView',
    { screen: '플레이북 > 데모 열기' });

  w = boot({ hash: '#playbook/PB1-03' });
  const hashOk = visibleView(w) === 'resultsView' && snap(w).s.organization.concurrentUsers === 40;
  const w3 = boot({ hash: '#manual' });
  rec('G-06', '플레이북', '주소로 바로 열기(#playbook/PB1-03, #manual)', '사례 조건이 적용된 대시보드, 사용자 설명서 화면',
    `#playbook/PB1-03 → ${visibleView(w)} 동시 ${snap(w).s.organization.concurrentUsers}명, #manual → ${visibleView(w3)}`, hashOk && visibleView(w3) === 'guideView',
    { smoke: true, screen: '주소 해시' });

  const banner = txt(w, '#demoBanner');
  const back = $(w, '#demoBanner [data-go="playbookView"]');
  if (back) back.click();
  const backView = visibleView(w);
  nav(w, 'quickView');
  type(w, '#requests', 30, true);
  rec('G-07', '플레이북', '데모 안내 줄과 돌아가기', '대시보드 위 "플레이북 데모 PB1-03" 줄, "플레이북으로" → 플레이북, 조건을 고치면 안내 줄 사라짐',
    `"${banner.slice(0, 30)}…", 돌아가기 → ${backView}, 수정 뒤 안내 줄 ${$(w, '#demoBanner') ? '남음' : '없음'}`,
    banner.includes('PB1-03') && backView === 'playbookView' && !$(w, '#demoBanner'), { screen: '대시보드 > 데모 안내' });

  // 사례별: 데모 열기 → 엔진 재계산 값 = 사례 결과 문구의 수치
  const labelsKo = { api: '상용 API', onprem: '온프레미스', cloud: '클라우드 GPU', hybrid: '하이브리드' };
  const fmt = (k, v) => k === 'vram' ? `${v.toLocaleString('ko-KR')}GB` : k === 'tokPerSec' ? `${v} tok/s` : ['apiTco', 'onprem', 'hybrid', 'hwPrice'].includes(k) ? `${v.toLocaleString('ko-KR')}만원` : k === 'recommended' ? labelsKo[v] : String(v);
  function compareExpect(S, exp, text) {
    const bad = [];
    const actual = { recommended: S.r.recommended, apiTco: Math.round(S.c.apiTco), onprem: Math.round(S.c.onprem), hybrid: Math.round(S.c.hybrid), hwPrice: Math.round(S.c.hwPrice),
      hw: S.c.hw.name, tokPerSec: S.c.tokPerSec, vram: +S.v.total.toFixed(1), breakevenText: S.c.breakevenText, vramShort: !!S.c.vramShort,
      excluded: Object.keys(S.r.excluded).filter(k => S.r.excluded[k]), confidence: S.conf };
    for (const [k, v] of Object.entries(exp)) {
      const a = actual[k];
      if (JSON.stringify(a) !== JSON.stringify(v)) bad.push(`${k}: 엔진 ${JSON.stringify(a)} ≠ 사례 ${JSON.stringify(v)}`);
      else if (!['excluded', 'vramShort'].includes(k) && !text.includes(fmt(k, v))) bad.push(`${k}: 결과 문구에 "${fmt(k, v)}" 없음`);
    }
    return bad;
  }
  for (const c of pbs[0].cases) {
    w = boot();
    nav(w, 'playbookView');
    $(w, `[data-pb-open="${c.id}"]`).click();
    S = { ...snap(w), conf: txt(w, '#sideConfidence') };
    let bad = compareExpect(S, c.expect, c.result);
    for (const cmp of c.compare || []) {
      const wc = boot();
      wc.eval(`state = validateProject(deepMerge(structuredClone(defaults), ${JSON.stringify(cmp.patch)})); renderAll();`);
      bad = bad.concat(compareExpect({ ...snap(wc), conf: '' }, cmp.expect, c.result).map(b => `비교안 ${b}`));
    }
    rec(c.id, '플레이북', c.question, `데모 열기 → 대시보드, 결과: ${c.result}`,
      bad.length ? bad.join(' / ') : `화면 ${visibleView(w)}, 1순위 ${S.r.recommended}, ${S.c.hw.name} ${S.c.tokPerSec} tok/s, VRAM ${S.v.total.toFixed(1)}GB, 온프레미스 ${Math.round(S.c.onprem)}, API ${Math.round(S.c.apiTco)}`,
      bad.length === 0 && visibleView(w) === 'resultsView' && txt(w, '#demoBanner').includes(c.id),
      { smoke: c.id === 'PB1-05', screen: c.path.map(p => p.label).join(' > ') });
  }

  process.stdout.write(JSON.stringify({ file: path.basename(file), smoke: smokeOnly, results, errors }, null, 2));
})().catch(e => {
  errors.push(`하네스 중단: ${e.stack || e}`);
  process.stdout.write(JSON.stringify({ file: path.basename(file), smoke: smokeOnly, results, errors }, null, 2));
});
