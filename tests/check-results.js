// e2e-harness.js 결과(JSON)를 읽어 요약을 출력하고, 실패·오류가 있으면 종료 코드 1을 돌려준다.
// 사용: node tests/check-results.js result.json [요약을 덧붙일 마크다운 파일]
const fs = require('fs');
const [file, summaryFile] = process.argv.slice(2);
let data;
try { data = JSON.parse(fs.readFileSync(file, 'utf8')); }
catch (e) { console.error(`결과 파일을 읽지 못했습니다: ${file} (${e.message})`); process.exit(1); }
const results = data.results || [];
const errors = data.errors || [];
const fails = results.filter(r => r.status !== 'Pass');
const byKind = {};
for (const r of results) {
  byKind[r.kind] = byKind[r.kind] || [0, 0];
  byKind[r.kind][r.status === 'Pass' ? 0 : 1]++;
}
const esc = s => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 200);
const lines = [
  `## TCO Simulator E2E: ${results.length}건 중 ${results.length - fails.length}건 통과`,
  '',
  Object.entries(byKind).map(([k, [p, f]]) => `${k} ${p}/${p + f}`).join(' · '),
  '',
];
if (fails.length) {
  lines.push('| ID | 시나리오 | 기대 결과 | 실제 결과 |', '|---|---|---|---|');
  for (const r of fails) lines.push(`| ${r.id} | ${esc(r.title)} | ${esc(r.expected)} | ${esc(r.actual)} |`);
  lines.push('');
}
if (errors.length) lines.push('### 페이지 스크립트 오류', '', ...errors.map(e => `- ${esc(e)}`), '');
if (!results.length) lines.push('결과가 비어 있습니다. 하네스가 중간에 멈췄는지 확인하세요.');
const text = lines.join('\n');
console.log(text);
if (summaryFile) fs.appendFileSync(summaryFile, text + '\n');
process.exit(fails.length || errors.length || !results.length ? 1 : 0);
