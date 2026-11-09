// S6 보조 스파이크: 카카오 도보 경로 안내문에 횡단보도 정보가 있는지 확인 (일회용)
// 실행: node spike/s6/walk-guidance.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const env = Object.fromEntries(
  fs.readFileSync(path.join(dir, '..', '.env'), 'utf8').split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const OUT = path.join(dir, '..', 'out', 's6');
fs.mkdirSync(OUT, { recursive: true });

// 수원 시내 도보 구간(큰길 건너기가 포함되도록 고름). x = 경도, y = 위도
const WALKS = [
  ['아주대 → 아주대.아주대학교병원 정류장 건너편', [127.0435, 37.2830], [127.0441, 37.2787]],
  ['수원시청역 → 수원시청', [127.0313, 37.2614], [127.0286, 37.2636]],
  ['수원역 → 수원역 버스환승센터', [127.0000, 37.2659], [126.9990, 37.2668]],
  ['인계동 나혜석거리 → 수원시청', [127.0330, 37.2640], [127.0286, 37.2636]],
  ['광교중앙역 → 경기도청', [127.0517, 37.2886], [127.0500, 37.2890]],
];

const summary = [];
for (const [label, [sx, sy], [ex, ey]] of WALKS) {
  const qs = new URLSearchParams({ start_x: String(sx), start_y: String(sy), end_x: String(ex), end_y: String(ey) });
  const res = await fetch(`https://dapi.kakao.com/v2/routing/walk?${qs}`, { headers: { Authorization: `KakaoAK ${env.KAKAO_REST_API_KEY}` } });
  const body = await res.json().catch(() => ({}));
  fs.writeFileSync(path.join(OUT, `walk_${summary.length}.json`), JSON.stringify(body, null, 2));
  const steps = (body.route?.legs ?? []).flatMap((leg) => leg.steps ?? []);
  const guidances = steps.map((s) => s.properties?.guidance ?? '');
  const stepKeys = [...new Set(steps.flatMap((s) => Object.keys(s.properties ?? {})))];
  summary.push({
    label, http: res.status, status: body.status,
    totalDistance: body.route?.properties?.totalDistance, totalTime: body.route?.properties?.totalTime,
    stepCount: steps.length, stepPropertyKeys: stepKeys,
    crosswalkMentions: guidances.filter((g) => /횡단|건널목|crosswalk/i.test(g)),
    guidances,
  });
}
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
for (const s of summary) {
  console.log(`\n=== ${s.label}  http ${s.http} status ${s.status}  ${s.totalDistance}m ${s.totalTime}s steps=${s.stepCount}`);
  console.log('  step keys:', s.stepPropertyKeys.join(', '));
  console.log('  횡단 언급:', s.crosswalkMentions.length ? s.crosswalkMentions : '없음');
  console.log('  안내문:', s.guidances.join(' | '));
}
