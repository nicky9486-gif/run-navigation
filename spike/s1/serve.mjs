// S1 스파이크용 로컬 서버 (일회용, 의존성 없음)
// - spike/.env 에서 SUPABASE_URL, SUPABASE_ANON_KEY(공개 키)만 /config.js 로 내려준다.
// - 카카오 OIDC: /kakao/start → 카카오 인가 → /kakao/callback 에서 서버가 code를 ID 토큰으로 교환한다.
//   KAKAO_CLIENT_SECRET 은 이 서버 안에서만 쓰고 브라우저로 보내지 않는다(실서비스에서는 Edge Function 역할).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const envText = fs.readFileSync(path.join(dir, '..', '.env'), 'utf8');
const env = Object.fromEntries(
  envText
    .split(/\r?\n/)
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => {
      const i = line.indexOf('=');
      return [line.slice(0, i), line.slice(i + 1).trim()];
    }),
);

const PORT = 5500;
const config = { url: env.SUPABASE_URL, key: env.SUPABASE_ANON_KEY };
const KAKAO_REDIRECT = `http://localhost:${PORT}/kakao/callback`;
const pendingStates = new Map(); // state -> mode

function html(res, status, body) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;margin:16px">${body}</body>`);
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function handleKakaoCallback(url, res) {
  const state = url.searchParams.get('state');
  const mode = pendingStates.get(state);
  pendingStates.delete(state);
  if (url.searchParams.get('error')) {
    html(res, 400, `<h1>카카오 인가 에러</h1><pre>${esc(url.searchParams.get('error'))}: ${esc(url.searchParams.get('error_description') ?? '')}</pre><a href="/">돌아가기</a>`);
    return;
  }
  if (!mode) { html(res, 400, '<h1>state 불일치</h1><a href="/">돌아가기</a>'); return; }
  const tokenRes = await fetch('https://kauth.kakao.com/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: env.KAKAO_REST_API_KEY,
      client_secret: env.KAKAO_CLIENT_SECRET,
      redirect_uri: KAKAO_REDIRECT,
      code: url.searchParams.get('code') ?? '',
    }),
  });
  const tok = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tok.id_token) {
    const safe = { http: tokenRes.status, error: tok.error, error_code: tok.error_code, error_description: tok.error_description, has_id_token: Boolean(tok.id_token), scope: tok.scope };
    html(res, 400, `<h1>토큰 교환 실패</h1><pre>${esc(JSON.stringify(safe, null, 2))}</pre><a href="/">돌아가기</a>`);
    return;
  }
  const payload = JSON.stringify({ mode, id_token: tok.id_token, access_token: tok.access_token, scope: tok.scope }).replace(/</g, '\\u003c');
  html(res, 200, `<p>카카오 토큰 수신, 테스트 페이지로 돌아갑니다…</p><script>sessionStorage.setItem('kakao_tokens', ${JSON.stringify(payload)}); location.replace('/');</script>`);
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;
    if (pathname === '/kakao/start') {
      const mode = url.searchParams.get('mode') === 'signin' ? 'signin' : 'link';
      const state = crypto.randomUUID();
      pendingStates.set(state, mode);
      const auth = new URL('https://kauth.kakao.com/oauth/authorize');
      auth.search = new URLSearchParams({
        client_id: env.KAKAO_REST_API_KEY,
        redirect_uri: KAKAO_REDIRECT,
        response_type: 'code',
        scope: 'openid,profile_nickname',
        state,
      }).toString();
      res.writeHead(302, { location: auth.toString() });
      res.end();
      return;
    }
    if (pathname === '/kakao/callback') {
      try { await handleKakaoCallback(url, res); } catch (e) { html(res, 500, `<pre>${esc(e.message)}</pre>`); }
      return;
    }
    if (pathname === '/config.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
      res.end(`window.S1_CONFIG = ${JSON.stringify(config)};`);
      return;
    }
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(fs.readFileSync(path.join(dir, 'index.html')));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  })
  .listen(PORT, 'localhost', () => {
    console.log(`S1 test page: http://localhost:${PORT}`);
  });
