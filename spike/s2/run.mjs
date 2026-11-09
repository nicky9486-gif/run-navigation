// S2~S4 스파이크: 카카오 대중교통 경로 ↔ 경기도 정류소·도착정보 매칭 검증 (일회용)
// 실행: node spike/s2/run.mjs
// - 키는 spike/.env 에서 읽는다. 로그와 저장 파일에는 키를 남기지 않는다.
// - 원본 응답은 spike/out/s2/ 에 저장한다(git 제외).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const env = Object.fromEntries(
  fs.readFileSync(path.join(dir, '..', '.env'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const OUT = path.join(dir, '..', 'out', 's2');
fs.mkdirSync(OUT, { recursive: true });

const KAKAO = 'https://dapi.kakao.com';
const GG_STATION = 'https://apis.data.go.kr/6410000/busstationservice/v2';
const GG_ARRIVAL = 'https://apis.data.go.kr/6410000/busarrivalservice/v2';

// 수원 출발·도착 쌍 (WGS84, x = 경도, y = 위도). 좌표는 대략적인 지점이다.
const PLACES = {
  아주대: [127.0435, 37.2830],
  수원역: [127.0000, 37.2659],
  수원시청: [127.0286, 37.2636],
  광교중앙역: [127.0517, 37.2886],
  영통역: [127.0717, 37.2516],
  성균관대역: [126.9710, 37.3000],
  수원종합운동장: [127.0110, 37.2995],
};
const PAIRS = [
  ['아주대', '수원역'],
  ['아주대', '수원시청'],
  ['광교중앙역', '수원역'],
  ['영통역', '아주대'],
  ['성균관대역', '수원시청'],
  ['수원종합운동장', '영통역'],
];

let calls = { kakao: 0, ggStation: 0, ggArrival: 0 };

function save(name, data) {
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 2));
}

async function kakaoGet(pathname, params) {
  calls.kakao++;
  const url = `${KAKAO}${pathname}?${new URLSearchParams(params)}`;
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${env.KAKAO_REST_API_KEY}` } });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 500) }; }
  return { status: res.status, body };
}

async function ggGet(base, op, params, counter) {
  calls[counter]++;
  const qs = new URLSearchParams({ serviceKey: env.DATA_GO_KR_SERVICE_KEY, format: 'json', ...params });
  const res = await fetch(`${base}/${op}?${qs}`);
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 500) }; }
  return { status: res.status, body };
}

// msgBody 안의 첫 배열(또는 단일 객체)을 꺼낸다. 필드 이름을 모르는 상태라 방어적으로.
function listFrom(body) {
  const msgBody = body?.response?.msgBody;
  if (!msgBody) return [];
  for (const v of Object.values(msgBody)) {
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') return [v];
  }
  return [];
}
function header(body) {
  const h = body?.response?.msgHeader;
  return h ? { resultCode: h.resultCode, resultMessage: h.resultMessage } : { raw: body?.raw ?? null };
}

const norm = (s) => String(s ?? '').replace(/\s+/g, '').replace(/[.·()\-]/g, '');
const normRoute = (s) => String(s ?? '').replace(/\s+/g, '');

function haversine([x1, y1], [x2, y2]) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (y2 - y1) * rad, dLng = (x2 - x1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(y1 * rad) * Math.cos(y2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const stationCache = new Map();
async function nearbyStations([x, y]) {
  const key = `${x.toFixed(5)},${y.toFixed(5)}`;
  if (stationCache.has(key)) return stationCache.get(key);
  const r = await ggGet(GG_STATION, 'getBusStationAroundListv2', { x: String(x), y: String(y) }, 'ggStation');
  const result = { http: r.status, header: header(r.body), list: listFrom(r.body), raw: r.body };
  stationCache.set(key, result);
  return result;
}

const arrivalCache = new Map();
async function arrivals(stationId) {
  if (arrivalCache.has(stationId)) return arrivalCache.get(stationId);
  const r = await ggGet(GG_ARRIVAL, 'getBusArrivalListv2', { stationId: String(stationId) }, 'ggArrival');
  const result = { http: r.status, header: header(r.body), list: listFrom(r.body), raw: r.body };
  arrivalCache.set(stationId, result);
  return result;
}

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));

const report = { ranAt: new Date().toISOString(), pairs: [], fieldSamples: {} };

for (const [from, to] of PAIRS) {
  const [sx, sy] = PLACES[from];
  const [ex, ey] = PLACES[to];
  const t = await kakaoGet('/v2/routing/publictraffic', {
    start_x: String(sx), start_y: String(sy), end_x: String(ex), end_y: String(ey),
  });
  save(`transit_${from}_${to}.json`, t.body);
  const pairResult = { pair: `${from} → ${to}`, http: t.status, status: t.body?.status ?? t.body?.msg ?? null, routes: [] };

  const routes = t.body?.routes ?? [];
  for (const [ri, route] of routes.slice(0, 2).entries()) {
    const rp = route.properties ?? {};
    const routeInfo = { index: ri, type: rp.type, totalTime: rp.totalTime, totalDistance: rp.totalDistance, transfers: rp.transfers, busSteps: [] };
    for (const step of route.steps ?? []) {
      const sp = step.properties ?? {};
      if (sp.type !== 'BUS') continue;
      const firstPoint = step.path?.points?.[0];
      const boardName = sp.stops?.[0]?.name ?? null;
      const vehicles = (sp.vehicles ?? []).map((v) => ({ type: v.type, name: v.name }));
      const bs = { boardStopName: boardName, alightStopName: sp.stops?.at(-1)?.name ?? null, firstPoint, vehicles, stepTime: sp.time };

      if (!firstPoint) { bs.match = 'no path point'; routeInfo.busSteps.push(bs); continue; }
      const near = await nearbyStations(firstPoint);
      if (!report.fieldSamples.stationAround && near.list[0]) report.fieldSamples.stationAround = near.list[0];
      bs.ggAround = { http: near.http, header: near.header, count: near.list.length };

      // 정류소 후보: 이름 일치 우선, 없으면 가장 가까운 정류소
      const cands = near.list.map((s) => {
        const sx2 = Number(s.x ?? s.gpsX ?? s.lng), sy2 = Number(s.y ?? s.gpsY ?? s.lat);
        return { s, dist: Number.isFinite(sx2) && Number.isFinite(sy2) ? Math.round(haversine(firstPoint, [sx2, sy2])) : null };
      });
      const nameHit = cands.filter((c) => norm(c.s.stationName) === norm(boardName));
      const partialHit = cands.filter((c) => norm(c.s.stationName).includes(norm(boardName)) || norm(boardName).includes(norm(c.s.stationName)));
      const byDist = [...cands].sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9));
      const chosen = (nameHit.length ? nameHit : partialHit.length ? partialHit : byDist).sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9))[0];
      bs.stationMatch = chosen ? {
        method: nameHit.length ? 'name_exact' : partialHit.length ? 'name_partial' : 'nearest',
        stationId: chosen.s.stationId, stationName: chosen.s.stationName, mobileNo: chosen.s.mobileNo, distM: chosen.dist,
        sameNameCount: nameHit.length,
      } : null;
      bs.nearestThree = byDist.slice(0, 3).map((c) => ({ stationName: c.s.stationName, stationId: c.s.stationId, distM: c.dist }));

      if (chosen?.s?.stationId) {
        const arr = await arrivals(chosen.s.stationId);
        if (!report.fieldSamples.arrival && arr.list[0]) report.fieldSamples.arrival = arr.list[0];
        const ggRoutes = arr.list.map((a) => ({ routeName: a.routeName, routeId: a.routeId, predictTime1: a.predictTime1, staOrder: a.staOrder }));
        bs.ggArrival = { http: arr.http, header: arr.header, count: arr.list.length };
        bs.routeMatch = vehicles.map((v) => {
          const hit = ggRoutes.find((g) => normRoute(g.routeName) === normRoute(v.name));
          return { kakao: v.name, kakaoType: v.type, matched: Boolean(hit), gg: hit ?? null };
        });
        bs.ggRouteNamesAtStation = ggRoutes.map((g) => g.routeName);
      }
      routeInfo.busSteps.push(bs);
    }
    pairResult.routes.push(routeInfo);
  }
  report.pairs.push(pairResult);
}

// S4: 카카오 장소 검색에 장소 ID가 있는지 (1회)
const place = await kakaoGet('/v2/local/search/keyword.json', { query: '아주대학교', size: '1' });
report.placeSearch = { http: place.status, first: place.body?.documents?.[0] ? pick(place.body.documents[0], ['id', 'place_name', 'x', 'y', 'category_group_code']) : place.body };

// 정류소 원본 응답 1개, 도착정보 원본 응답 1개 저장(필드 확인용)
const firstStation = [...stationCache.values()][0];
if (firstStation) save('gg_station_around_sample.json', firstStation.raw);
const firstArrival = [...arrivalCache.values()][0];
if (firstArrival) save('gg_arrival_sample.json', firstArrival.raw);

report.calls = calls;
save('report.json', report);

// 요약 출력
for (const p of report.pairs) {
  console.log(`\n=== ${p.pair}  (http ${p.http}, status ${p.status}) routes=${p.routes.length}`);
  for (const r of p.routes) {
    console.log(`  route#${r.index} ${r.type} ${r.totalTime}s transfers=${r.transfers}`);
    for (const b of r.busSteps) {
      const sm = b.stationMatch;
      console.log(`    탑승 "${b.boardStopName}" → ${sm ? `${sm.method} ${sm.stationName}(${sm.stationId}) ${sm.distM}m` : `매칭 실패 ${JSON.stringify(b.ggAround ?? b.match)}`}`);
      for (const m of b.routeMatch ?? []) console.log(`      노선 ${m.kakao}(${m.kakaoType}) → ${m.matched ? `OK routeId=${m.gg.routeId} predict=${m.gg.predictTime1}` : 'NO MATCH'}`);
      if (b.routeMatch?.some((m) => !m.matched)) console.log(`      (정류소 노선 목록: ${JSON.stringify(b.ggRouteNamesAtStation)})`);
    }
  }
}
console.log('\nplaceSearch:', JSON.stringify(report.placeSearch));
console.log('fieldSamples keys:', Object.fromEntries(Object.entries(report.fieldSamples).map(([k, v]) => [k, Object.keys(v)])));
console.log('calls:', calls);
