import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE_NAME = 'ans_session';
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
const MAX_FAILS = 5;
const LOCK_MS = 15_000;

function sha256(value) {
  return createHash('sha256').update(String(value), 'utf8').digest();
}

function safeEqual(a, b) {
  const ha = sha256(a);
  const hb = sha256(b);
  return timingSafeEqual(ha, hb);
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function signToken(username, secret, exp) {
  const payload = `${username}.${exp}`;
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token, expectedUser, secret) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [user, expStr, sig] = parts;
  if (!safeEqual(user, expectedUser)) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expectedSig = createHmac('sha256', secret).update(`${user}.${expStr}`).digest('base64url');
  return safeEqual(sig, expectedSig);
}

function readRawBody(req, limit = 8192) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body) > limit) {
        reject(Object.assign(new Error('请求过长'), { status: 413 }));
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function renderLoginHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f2ecdd" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#161513" media="(prefers-color-scheme: dark)">
<title>小说书房 · 启扉</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.json">
<style>
  :root{
    color-scheme:light dark;
    --bg:#f2ecdd;
    --paper:#faf6ea;
    --wash:#ece4cf;
    --line:#d5c9ae;
    --line-soft:rgba(130,112,79,.16);
    --ink:#2c2317;
    --ink-soft:#665942;
    --faint:#8a7d65;
    --accent:#2b2217;
    --accent-fg:#f7f2e5;
    --seal:#93271e;
    --seal-fg:#fbf8f2;
    --err:#9c2c24;
    --err-bg:#f8ebe8;
    --shadow:0 24px 60px rgba(48,36,18,.12),0 2px 6px rgba(48,36,18,.06);
  }
  @media (prefers-color-scheme: dark){
    :root{
      --bg:#141311;
      --paper:#1d1c19;
      --wash:#272520;
      --line:#3a362e;
      --line-soft:rgba(218,205,178,.09);
      --ink:#ece7dc;
      --ink-soft:#a89f8d;
      --faint:#7d7567;
      --accent:#ede6d8;
      --accent-fg:#1a1814;
      --seal:#c7553b;
      --seal-fg:#fbf8f2;
      --err:#f0a398;
      --err-bg:#2d1f1d;
      --shadow:0 24px 60px rgba(0,0,0,.55),0 2px 8px rgba(0,0,0,.35);
    }
  }
  *{box-sizing:border-box}
  html,body{height:100%;margin:0;padding:0}
  body{
    min-height:100svh;
    display:flex;
    align-items:center;
    justify-content:center;
    padding:24px 18px;
    background-color:var(--bg);
    background-image:
      radial-gradient(circle at 18% 15%, rgba(147,39,30,.055), transparent 46%),
      radial-gradient(circle at 82% 85%, rgba(120,96,58,.08), transparent 50%),
      repeating-linear-gradient(90deg, transparent 0, transparent 47px, var(--line-soft) 47px, var(--line-soft) 48px);
    color:var(--ink);
    font-family:"Segoe UI Variable Text","PingFang SC","Microsoft YaHei UI","Microsoft YaHei",sans-serif;
    -webkit-font-smoothing:antialiased;
  }
  .folio{
    position:relative;
    width:100%;
    max-width:400px;
    background:var(--paper);
    border:1px solid var(--line);
    border-radius:14px;
    box-shadow:var(--shadow);
    padding:42px 32px 30px;
    overflow:hidden;
    animation:enter .42s cubic-bezier(.2,.7,.2,1) both;
  }
  .folio::before{
    content:"";
    position:absolute;
    inset:9px;
    border:1px solid var(--line-soft);
    border-radius:9px;
    pointer-events:none;
  }
  .corner{
    position:absolute;
    width:12px;
    height:12px;
    border-color:var(--seal);
    opacity:.55;
    pointer-events:none;
  }
  .corner.tl{top:14px;left:14px;border-top:1.5px solid;border-left:1.5px solid}
  .corner.tr{top:14px;right:14px;border-top:1.5px solid;border-right:1.5px solid}
  .corner.bl{bottom:14px;left:14px;border-bottom:1.5px solid;border-left:1.5px solid}
  .corner.br{bottom:14px;right:14px;border-bottom:1.5px solid;border-right:1.5px solid}
  .crest{
    display:flex;
    flex-direction:column;
    align-items:center;
    text-align:center;
    margin-bottom:28px;
  }
  .seal{
    width:52px;
    height:52px;
    border-radius:9px;
    background:var(--seal);
    color:var(--seal-fg);
    display:grid;
    place-items:center;
    font-family:"KaiTi","STKaiti","Songti SC",serif;
    font-size:29px;
    line-height:1;
    box-shadow:0 6px 18px rgba(147,39,30,.26), inset 0 0 0 2px rgba(255,250,240,.18);
    margin-bottom:16px;
    user-select:none;
  }
  .title{
    margin:0;
    font-family:"Songti SC","STSong","KaiTi","STKaiti","SimSun",serif;
    font-size:26px;
    font-weight:600;
    letter-spacing:.22em;
    text-indent:.22em;
    color:var(--ink);
  }
  .subtitle{
    margin:8px 0 0;
    font-size:12px;
    letter-spacing:.2em;
    text-indent:.2em;
    color:var(--ink-soft);
  }
  .divider{
    display:flex;
    align-items:center;
    gap:10px;
    margin:18px 0 0;
    width:72%;
  }
  .divider span{
    flex:1;
    height:1px;
    background:var(--line);
  }
  .divider i{
    width:5px;
    height:5px;
    transform:rotate(45deg);
    background:var(--seal);
    opacity:.7;
  }
  form{position:relative;z-index:1}
  .field{margin-bottom:16px}
  label{
    display:block;
    margin:0 0 7px;
    font-size:12.5px;
    letter-spacing:.1em;
    color:var(--ink-soft);
  }
  .input-wrap{position:relative}
  input[type="text"],input[type="password"]{
    width:100%;
    height:44px;
    padding:0 14px;
    border:1px solid var(--line);
    border-radius:8px;
    background:var(--bg);
    color:var(--ink);
    font:inherit;
    font-size:15px;
    outline:none;
    transition:border-color .16s ease, box-shadow .16s ease, background .16s ease;
    -webkit-appearance:none;
  }
  input[type="password"],input.has-toggle{padding-right:42px}
  input:focus{
    border-color:var(--seal);
    background:var(--paper);
    box-shadow:0 0 0 3px color-mix(in srgb, var(--seal) 14%, transparent);
  }
  input::placeholder{color:var(--faint);font-size:14px}
  .toggle-pw{
    position:absolute;
    right:6px;
    top:50%;
    transform:translateY(-50%);
    width:34px;
    height:34px;
    border:0;
    border-radius:6px;
    background:transparent;
    color:var(--ink-soft);
    display:grid;
    place-items:center;
    cursor:pointer;
    transition:background .15s ease, color .15s ease;
  }
  .toggle-pw:hover{background:var(--wash);color:var(--ink)}
  .error-box{
    display:none;
    margin:0 0 14px;
    padding:9px 12px;
    border-radius:7px;
    background:var(--err-bg);
    border:1px solid color-mix(in srgb, var(--err) 28%, transparent);
    color:var(--err);
    font-size:13px;
    line-height:1.45;
  }
  .error-box.show{display:block;animation:shake .3s ease}
  .submit{
    width:100%;
    height:46px;
    margin-top:6px;
    border:0;
    border-radius:8px;
    background:var(--accent);
    color:var(--accent-fg);
    font-family:"Songti SC","STSong","KaiTi","PingFang SC",sans-serif;
    font-size:16px;
    font-weight:600;
    letter-spacing:.28em;
    text-indent:.28em;
    cursor:pointer;
    transition:transform .12s ease, opacity .15s ease, filter .15s ease;
  }
  .submit:hover{filter:brightness(1.08)}
  .submit:active{transform:translateY(1px)}
  .submit:disabled{opacity:.62;cursor:wait}
  .foot{
    margin:22px 0 0;
    padding-top:14px;
    border-top:1px dashed var(--line);
    text-align:center;
    font-size:11.5px;
    letter-spacing:.08em;
    color:var(--faint);
  }
  @keyframes enter{
    from{opacity:0;transform:translateY(10px) scale(.985)}
    to{opacity:1;transform:none}
  }
  @keyframes shake{
    0%,100%{transform:translateX(0)}
    25%{transform:translateX(-5px)}
    75%{transform:translateX(5px)}
  }
  @media (max-width:440px){
    .folio{padding:36px 24px 26px;border-radius:12px}
    .title{font-size:24px}
  }
</style>
</head>
<body>
  <main class="folio" role="main">
    <span class="corner tl"></span>
    <span class="corner tr"></span>
    <span class="corner bl"></span>
    <span class="corner br"></span>
    <header class="crest">
      <div class="seal" aria-hidden="true">書</div>
      <h1 class="title">小说书房</h1>
      <p class="subtitle">墨格案头 · 私人创作工作台</p>
      <div class="divider" aria-hidden="true"><span></span><i></i><span></span></div>
    </header>
    <form id="login-form" autocomplete="on" novalidate>
      <div id="error-box" class="error-box" role="alert"></div>
      <div class="field">
        <label for="username">账 号</label>
        <div class="input-wrap">
          <input id="username" name="username" type="text" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="请输入账号" required>
        </div>
      </div>
      <div class="field">
        <label for="password">密 钥</label>
        <div class="input-wrap">
          <input id="password" name="password" class="has-toggle" type="password" autocomplete="current-password" placeholder="请输入密钥" required>
          <button id="toggle-pw" class="toggle-pw" type="button" aria-label="显示或隐藏密码" title="显示或隐藏密码">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"/>
              <circle cx="12" cy="12" r="2.8"/>
            </svg>
          </button>
        </div>
      </div>
      <button id="submit-btn" class="submit" type="submit">启扉入座</button>
    </form>
    <p class="foot">私人书房 · 登录后 30 天免密驻留</p>
  </main>
  <script src="/login.js" defer></script>
</body>
</html>`;
}

export function createStudioAuth({
  user = process.env.STUDIO_AUTH_USER || 'admin',
  pass = process.env.STUDIO_AUTH_PASS || '',
  secret = process.env.STUDIO_AUTH_SECRET || '',
} = {}) {
  const enabled = Boolean(pass);
  const derivedSecret = secret || (enabled ? createHash('sha256').update(`${user}:${pass}:ans-session-v1`).digest('hex') : '');
  const failTracker = new Map();

  function clientIp(req) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
    return req.socket?.remoteAddress || 'local';
  }

  function isAuthenticated(req) {
    if (!enabled) return true;
    const cookies = parseCookies(req.headers.cookie);
    return verifyToken(cookies[COOKIE_NAME], user, derivedSecret);
  }

  function sendJson(res, status, data, extraHeaders = {}) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders });
    res.end(JSON.stringify(data));
  }

  async function handle(req, res, pathname) {
    if (!enabled) return false;

    // Public assets needed by login page
    if (pathname === '/login.js' || pathname === '/favicon.svg' || pathname === '/manifest.json') {
      return false;
    }

    if (pathname === '/login' && req.method === 'GET') {
      if (isAuthenticated(req)) {
        res.writeHead(302, { Location: '/' });
        res.end();
        return true;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderLoginHtml());
      return true;
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const ip = clientIp(req);
      const rec = failTracker.get(ip);
      if (rec && rec.until > Date.now()) {
        const waitSec = Math.ceil((rec.until - Date.now()) / 1000);
        sendJson(res, 429, { error: `尝试过于频繁，请 ${waitSec} 秒后再试` });
        return true;
      }

      try {
        const raw = await readRawBody(req);
        let u = '';
        let p = '';
        const ct = String(req.headers['content-type'] || '');
        if (ct.includes('application/json')) {
          const parsed = JSON.parse(raw || '{}');
          u = String(parsed.username || '').trim();
          p = String(parsed.password || '');
        } else {
          const params = new URLSearchParams(raw);
          u = String(params.get('username') || '').trim();
          p = String(params.get('password') || '');
        }

        const ok = safeEqual(u, user) && safeEqual(p, pass);
        if (!ok) {
          const prevCount = rec && rec.until > 0 && rec.until <= Date.now() ? 0 : (rec?.count || 0);
          const count = prevCount + 1;
          if (count >= MAX_FAILS) {
            failTracker.set(ip, { count: 0, until: Date.now() + LOCK_MS });
            sendJson(res, 429, { error: '连续输错多次，请 15 秒后再试' });
          } else {
            failTracker.set(ip, { count, until: 0 });
            sendJson(res, 401, { error: '账号或密钥不正确，请重试' });
          }
          return true;
        }

        failTracker.delete(ip);
        const exp = Date.now() + MAX_AGE_SECONDS * 1000;
        const token = signToken(user, derivedSecret, exp);
        sendJson(
          res,
          200,
          { ok: true, user },
          { 'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${MAX_AGE_SECONDS}` },
        );
      } catch (err) {
        sendJson(res, err.status || 400, { error: err.message || '请求格式错误' });
      }
      return true;
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0` },
      );
      return true;
    }

    if (isAuthenticated(req)) return false;

    if (pathname.startsWith('/api/')) {
      sendJson(res, 401, { error: '请先登录', redirect: '/login' });
    } else {
      res.writeHead(302, { Location: '/login' });
      res.end();
    }
    return true;
  }

  return { enabled, handle, isAuthenticated };
}
