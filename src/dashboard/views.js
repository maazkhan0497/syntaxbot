export function renderLanding() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PATHS — Discord bot dashboard</title>
  <style>
    :root {
      --bg: #0b0d10;
      --panel: #15181d;
      --panel-2: #1c2026;
      --border: #262b33;
      --text: #e6e9ef;
      --muted: #9aa4b2;
      --accent: #c0392b;
      --accent-2: #e74c3c;
      --green: #57f287;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Inter', system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: radial-gradient(1200px 600px at 50% -10%, #1a1f26 0%, var(--bg) 60%);
      color: var(--text);
      min-height: 100vh;
    }
    .wrap { max-width: 1100px; margin: 0 auto; padding: 48px 24px 80px; }
    header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 48px; }
    .brand { display: flex; align-items: center; gap: 12px; font-weight: 700; font-size: 20px; }
    .brand .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 12px var(--accent); }
    nav a { color: var(--muted); text-decoration: none; margin-left: 24px; font-size: 14px; }
    nav a:hover { color: var(--text); }
    .hero { text-align: center; padding: 40px 0 60px; }
    .hero h1 { font-size: clamp(36px, 6vw, 64px); margin: 0 0 16px; letter-spacing: -0.02em; }
    .hero h1 span { color: var(--accent-2); }
    .hero p { color: var(--muted); font-size: 18px; max-width: 640px; margin: 0 auto 32px; line-height: 1.6; }
    .cta { display: inline-flex; gap: 12px; }
    .btn { padding: 12px 22px; border-radius: 10px; font-weight: 600; text-decoration: none; font-size: 14px; border: 1px solid var(--border); }
    .btn.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
    .btn.ghost { background: var(--panel); color: var(--text); }
    .btn:hover { filter: brightness(1.1); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 18px; margin-top: 24px; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 22px; }
    .card h3 { margin: 0 0 8px; font-size: 16px; }
    .card p { color: var(--muted); font-size: 14px; line-height: 1.5; margin: 0; }
    .card .emoji { font-size: 24px; margin-bottom: 10px; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin: 40px 0; }
    .stat { background: var(--panel-2); border: 1px solid var(--border); border-radius: 12px; padding: 18px; text-align: center; }
    .stat .num { font-size: 28px; font-weight: 700; }
    .stat .label { color: var(--muted); font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; }
    footer { text-align: center; color: var(--muted); font-size: 13px; margin-top: 60px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="brand"><span class="dot"></span> PATHS</div>
      <nav>
        <a href="/shop-preview">Shop preview</a>
        <a href="/dashboard">Dashboard</a>
      </nav>
    </header>
    <section class="hero">
      <h1>One bot. <span>Every system.</span></h1>
      <p>PATHS is a Discord bot with economy, leveling, verification, vouches, troll commands, giveaways and a full web dashboard. Built for one server, tuned for many.</p>
      <div class="cta">
        <a class="btn primary" href="/dashboard">Open dashboard</a>
        <a class="btn ghost" href="/shop-preview">Preview the shop</a>
      </div>
    </section>
    <div class="stats">
      <div class="stat"><div class="num">88</div><div class="label">Slash commands</div></div>
      <div class="stat"><div class="num">10</div><div class="label">Shop categories</div></div>
      <div class="stat"><div class="num">24/7</div><div class="label">Uptime</div></div>
      <div class="stat"><div class="num">∞</div><div class="label">Shards to earn</div></div>
    </div>
    <div class="grid">
      <div class="card"><div class="emoji">💰</div><h3>Economy</h3><p>Shards, daily rewards, work, fishing, mining, robbing, investing and a full market.</p></div>
      <div class="card"><div class="emoji">🛍️</div><h3>Shop</h3><p>Roles, rank cards, gear, apartments, buildings, jets, yachts and infrastructure.</p></div>
      <div class="card"><div class="emoji">🏆</div><h3>Leveling</h3><p>XP, rank cards with custom themes, boosts and leaderboards.</p></div>
      <div class="card"><div class="emoji">🛡️</div><h3>Verification</h3><p>OAuth gate with role-based channel locks and onboarding questions.</p></div>
      <div class="card"><div class="emoji">🤝</div><h3>Vouches</h3><p>Community reputation with anti-abuse rules and a public leaderboard.</p></div>
      <div class="card"><div class="emoji">🎭</div><h3>Troll commands</h3><p>UwU, lisp and shake speech locks you can buy in the shop.</p></div>
    </div>
    <footer>PATHS · built with discord.js · <a href="/healthz" style="color:var(--muted)">healthz</a></footer>
  </div>
</body>
</html>`;
}

export function renderDashboardView() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PATHS — Dashboard</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b0d10; color: #e6e9ef; margin: 0; padding: 40px; }
    h1 { color: #c0392b; }
    .card { background: #15181d; border: 1px solid #262b33; border-radius: 12px; padding: 20px; margin: 12px 0; }
    a { color: #e74c3c; }
  </style>
</head>
<body>
  <h1>PATHS Dashboard</h1>
  <p>Authenticated view. Provide a bot-owner token via <code>Authorization: Bearer &lt;token&gt;</code>.</p>
  <div class="card"><a href="/">← Back to landing</a></div>
</body>
</html>`;
}
