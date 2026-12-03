/** Server-rendered views. No template engine, no client framework, no CDN. */

import { createHash } from 'node:crypto';
import { escapeHtml as e } from './html.js';

const CSS = `
:root{--bg:#050506;--bg2:#0a0a0c;--surface:#0a0a0c;--surface-hi:#111114;--surface-top:#16161a;--surface-raise:#1d1d22;
--panel:#0b0b0c;--panel2:#111114;--line:#ffffff12;--line2:#ffffff24;--hover:#ffffff0f;
--text:#ececee;--muted:#ececee9e;--subtle:#ececee6b;--brand:#5865f2;--brand2:#ececee;--accent:#d6d6db;
--ok:#7ee2a8;--warn:#f0b232;--danger:#ef6b6f;--radius:20px;--card-radius:20px;
--shadow:0 24px 60px -20px #000000d9;
--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
--spring:cubic-bezier(.34,1.56,.64,1);--spring-soft:cubic-bezier(.22,1.4,.38,1);--ease-out:cubic-bezier(.2,.9,.25,1)}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scrollbar-color:#4a4a52 #0a0a0c}
body{margin:0;min-height:100vh;background:var(--bg);
color:var(--text);font:15px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
-webkit-font-smoothing:antialiased;overflow-x:hidden}
.glow{position:fixed;top:-46vh;left:50%;transform:translateX(-50%);width:min(1600px,120vw);height:90vh;z-index:0;pointer-events:none;
background:radial-gradient(closest-side,rgba(255,255,255,.07),transparent 72%)}
header.top,main,footer.foot{position:relative;z-index:1}
a{color:var(--brand2);text-decoration:none}a:hover{text-decoration:underline}
:focus-visible{outline:2px solid var(--brand2);outline-offset:2px}
header.top{position:sticky;top:12px;z-index:40;display:flex;align-items:center;gap:16px;width:min(1200px,calc(100% - 32px));
margin:12px auto 0;padding:9px 10px 9px 12px;border-radius:18px;background:rgba(10,10,12,.82);
-webkit-backdrop-filter:blur(20px) saturate(1.4);backdrop-filter:blur(20px) saturate(1.4);
box-shadow:inset 0 0 0 1px var(--line),0 20px 50px -34px #000}
.brand{font-weight:650;letter-spacing:-.02em;font-size:16px;display:flex;align-items:center;gap:10px;color:var(--text);white-space:nowrap}
.brand:hover{text-decoration:none;color:#fff}
.logo{width:30px;height:30px;border-radius:10px;background:var(--surface-top);display:grid;place-items:center;
font-size:15px;color:var(--text);box-shadow:inset 0 0 0 1px var(--line2),inset 0 1px 0 #ffffff1f}
.top nav{display:flex;gap:2px;margin:0 auto;align-items:center;font-size:14px}
.top nav>a{padding:8px 14px;border-radius:999px;color:var(--muted);font-weight:500;transition:background .18s,color .18s}
.top nav>a:hover,.top nav>a.on{background:var(--hover);color:var(--text);text-decoration:none}
.top-actions{display:flex;align-items:center;gap:8px;margin-left:auto}
.user{display:flex;align-items:center;gap:8px;color:var(--text);padding:4px 12px 4px 4px;border-radius:999px;
box-shadow:inset 0 0 0 1px var(--line);transition:box-shadow .18s;max-width:min(280px,34vw)}
.user-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.user:hover{text-decoration:none;box-shadow:inset 0 0 0 1px var(--line2)}
.user img{width:26px;height:26px;border-radius:50%;object-fit:cover}
.ghost{padding:8px 12px;border-radius:999px;font-size:13.5px;color:var(--muted);white-space:nowrap}
.ghost:hover{color:var(--text);text-decoration:none;background:var(--hover)}
main{max-width:1200px;margin:0 auto;padding:36px 20px 88px}
h1{font-size:30px;letter-spacing:-.03em;margin:0 0 6px;line-height:1.15;font-weight:700}
h2{font-size:17.5px;margin:0 0 14px;letter-spacing:-.02em;font-weight:650}
h3{font-size:12px;margin:0 0 10px;color:var(--muted);text-transform:uppercase;letter-spacing:.14em}
p.lead{color:var(--muted);margin:0 0 24px;max-width:74ch}
.grid{display:grid;gap:16px}
.cols-2{grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
.cols-3{grid-template-columns:repeat(auto-fit,minmax(210px,1fr))}
.card{position:relative;background:var(--surface);border:1px solid var(--line);
border-radius:var(--radius);padding:22px;box-shadow:inset 0 1px 0 #ffffff0a}
.card:hover{border-color:var(--line2)}
.stat{font-size:34px;font-weight:700;letter-spacing:-.04em;background:linear-gradient(180deg,#fff,#c9c9d1);-webkit-background-clip:text;background-clip:text;color:transparent}
.stat-label{color:var(--muted);font-size:13px}
.badge{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700;
background:#ffffff0f;color:#d7d7dd;border:1px solid var(--line);letter-spacing:.02em}
.badge.ok{background:rgba(59,165,93,.14);color:#6fe08f;border-color:rgba(59,165,93,.35)}
.badge.warn{background:rgba(250,166,26,.12);color:#ffc861;border-color:rgba(250,166,26,.32)}
.badge.off{background:#ffffff0a;color:#8d8d96;border-color:var(--line)}
.badge.premium{background:linear-gradient(135deg,rgba(250,166,26,.2),rgba(168,85,247,.2));color:#ffd479;border-color:rgba(250,166,26,.35)}
label{display:block;font-size:12.5px;color:var(--muted);margin:0 0 6px;font-weight:600}
input[type=text],input[type=number],input[type=search],input:not([type]),select,select[multiple],textarea{width:100%;padding:11px 13px;border-radius:12px;border:1px solid var(--line);
background:#0d0d10;color:var(--text);font-size:14px;font-family:inherit;transition:border-color .15s,box-shadow .15s}
select[multiple]{min-height:112px;padding:8px;scrollbar-color:#4a4a52 #0d0d10}
textarea{resize:vertical;line-height:1.5}
input:hover,select:hover,textarea:hover{border-color:var(--line2)}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--brand);box-shadow:0 0 0 3px rgba(88,101,242,.25)}
.preview{border:1px dashed var(--line);border-radius:12px;padding:16px;background:var(--surface-hi)}
.preview b{font-size:16px}
.field{margin-bottom:14px}
.row{display:flex;gap:12px;flex-wrap:wrap}.row>*{flex:1;min-width:150px}
.check{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface-hi);margin-bottom:8px}
.check:hover{border-color:var(--line2)}
.check input{accent-color:var(--brand);width:17px;height:17px}
.check span{font-size:14px;color:var(--text)}
button,.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 18px;border-radius:999px;border:0;
background:var(--brand);color:#fff;font-weight:650;font-size:14px;cursor:pointer;text-decoration:none;
transition:background .18s,box-shadow .18s;
box-shadow:inset 0 0 0 1px #ffffff14,inset 0 1px 0 #ffffff59,0 10px 24px -14px rgba(88,101,242,.9)}
button:hover,.btn:hover{background:#6673f4;text-decoration:none;transform:none}
button:active,.btn:active{transform:none}
.btn.secondary{background:var(--surface-top);color:var(--text);box-shadow:inset 0 0 0 1px var(--line),inset 0 1px 0 #ffffff1f}
.btn.secondary:hover{background:var(--surface-raise);filter:none}
.btn.danger{background:linear-gradient(135deg,#c0392f,#ed4245);box-shadow:none}
.btn.small{padding:7px 12px;font-size:13px;border-radius:999px}
.table-scroll{overflow-x:auto;border-radius:14px}
button[disabled]{opacity:.55;cursor:not-allowed;transform:none}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:left;padding:11px 8px;border-bottom:1px solid var(--line);vertical-align:middle}
th{color:var(--muted);font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:.08em}
tbody tr:hover{background:rgba(255,255,255,.018)}
tr:last-child td{border-bottom:0}
.muted{color:var(--muted)}small.muted{font-size:12.5px}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;background:#0d0d10;border:1px solid var(--line);
padding:2px 6px;border-radius:7px;color:#d6d6de}
.flash{padding:12px 16px;border-radius:12px;margin-bottom:18px;font-size:14px;border:1px solid;display:flex;gap:10px;align-items:flex-start}
.flash.ok{background:rgba(59,165,93,.12);border-color:rgba(59,165,93,.4);color:#8bf0a7}
.flash.error{background:rgba(237,66,69,.12);border-color:rgba(237,66,69,.4);color:#ff9a9c}
nav.tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 22px;padding-bottom:12px;border-bottom:1px solid var(--line)}
nav.tabs a{padding:8px 13px;border-radius:999px;font-size:13.5px;color:var(--muted);border:1px solid transparent}
nav.tabs a:hover{background:var(--hover);text-decoration:none;color:var(--text)}
nav.tabs a.active{background:#ffffff14;border-color:var(--line2);color:#fff;font-weight:600}
.guilds{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px}
.guild{display:flex;align-items:center;gap:14px;padding:16px;border:1px solid var(--line);border-radius:var(--radius);
background:linear-gradient(180deg,var(--panel),var(--panel2));transition:transform .15s,border-color .15s;box-shadow:var(--shadow)}
.guild:hover{border-color:var(--line2);transform:translateY(-2px);text-decoration:none}
.avatar{width:44px;height:44px;border-radius:12px;background:var(--surface-raise);display:grid;place-items:center;font-weight:800;overflow:hidden;flex:none}
.avatar img{width:100%;height:100%;object-fit:cover}
.hero{padding:64px 24px 40px;text-align:center;position:relative}
.hero h1{font-size:clamp(30px,4.6vw,50px);letter-spacing:-1.8px;margin-bottom:18px;line-height:1.06;
background:linear-gradient(120deg,#fff 12%,#c7c2ff 46%,#a78bfa 72%,#67e8f9);-webkit-background-clip:text;background-clip:text;color:transparent}
.hero p{color:var(--muted);max-width:660px;margin:0 auto 28px;font-size:16.5px}
.eyebrow{display:inline-flex;align-items:center;gap:8px;padding:6px 13px;border-radius:999px;font-size:12px;font-weight:700;
letter-spacing:.1em;text-transform:uppercase;color:#c7d0ff;background:rgba(99,102,241,.12);border:1px solid rgba(129,140,248,.4);margin-bottom:18px}
.eyebrow::before{content:"";width:6px;height:6px;border-radius:50%;background:#22d3ee;box-shadow:0 0 12px 2px rgba(34,211,238,.7)}
.page-hero{padding:18px 0 26px}
.page-hero h1{margin-bottom:10px}
.hero-stats{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}
.hero-stats span{display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border-radius:12px;border:1px solid var(--line);
background:rgba(18,21,33,.8);font-size:13px;color:var(--muted)}
.hero-stats b{color:var(--text);font-size:14px}
.feature{padding:20px;border:1px solid var(--line);border-radius:var(--radius);background:linear-gradient(180deg,rgba(22,25,38,.9),rgba(13,15,24,.92));transition:border-color .18s,transform .18s}
.feature:hover{border-color:rgba(129,140,248,.45);transform:translateY(-2px)}
.feature b{display:block;margin-bottom:4px}
.price{font-size:13px;color:var(--muted)}
.chart{width:100%;height:170px}
footer.foot{position:relative;z-index:1;color:var(--subtle);font-size:12.5px;text-align:center;padding:26px;border-top:1px solid var(--line)}
.checklist{max-height:440px;overflow:auto;padding-right:6px}
.checklist .check{align-items:flex-start}
.checklist .check span{display:block}
.checklist .check code{font-size:12.5px}
.toast{display:none}
.toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:0 0 18px}
.toolbar input[type=search]{max-width:420px}
.searchfield{position:relative;flex:1;min-width:260px;max-width:460px}
.searchfield input{padding-left:40px;height:46px;border-radius:13px;background:#0b0b0d}
.searchfield span{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:#6b7694;font-size:15px;pointer-events:none}
.catfilters{display:flex;gap:7px;flex-wrap:wrap;margin:0 0 22px}
.catfilters button{display:inline-flex;align-items:center;gap:7px;background:#0b0b0d;border:1px solid var(--line);color:var(--muted);
font-weight:600;font-size:12.5px;padding:8px 13px;border-radius:999px;box-shadow:none;transition:color .16s,background .16s,border-color .16s}
.catfilters button .muted{font-size:11.5px;opacity:.75}
.catfilters button:hover{filter:none;background:#15151a;color:var(--text);transform:none;border-color:var(--line2)}
.catfilters button.active{background:#ffffff14;border-color:var(--line2);color:#fff;box-shadow:none}
.command-grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(302px,1fr))}
.command{position:relative;display:flex;flex-direction:column;gap:12px;padding:20px;border-radius:16px;
border:1px solid var(--line);background:linear-gradient(158deg,#0b0b0d,#08080a);overflow:hidden;
transition:transform .22s cubic-bezier(.2,.7,.3,1),border-color .22s,box-shadow .22s;animation:rise .5s both;animation-delay:calc(var(--i,0)*16ms)}
.command::before{content:"";position:absolute;inset:0 0 auto;height:2px;opacity:.55;
background:linear-gradient(90deg,transparent,var(--cat,#6366f1),transparent)}
.command::after{content:"";position:absolute;inset:-46% -18% auto;height:230px;pointer-events:none;opacity:0;transition:opacity .25s;
background:radial-gradient(closest-side,color-mix(in srgb,var(--cat,#6366f1) 26%,transparent),transparent)}
.command:hover{transform:translateY(-4px);border-color:var(--line2);box-shadow:0 32px 60px -40px #000}
.command:hover::after{opacity:1}
.command-head{display:flex;align-items:center;gap:9px;flex-wrap:wrap;position:relative}
.command-head code{background:#0d0d10;border-color:var(--line);color:#e6e6ea;font-weight:600;font-size:13px}
.command-title{display:flex;align-items:center;gap:11px;min-width:0}
.command-name{font-family:var(--mono);font-size:15px;font-weight:700;color:var(--text);letter-spacing:-.2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cat-tile{width:38px;height:38px;flex:none;border-radius:12px;display:grid;place-items:center;font-size:18px;line-height:1;
background:color-mix(in srgb,var(--cat,#6366f1) 16%,#0d1019);border:1px solid color-mix(in srgb,var(--cat,#6366f1) 42%,transparent)}
.command p{margin:0;color:var(--muted);font-size:13.5px;line-height:1.55;position:relative}
.command-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:auto}
.command-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:14px;padding-top:12px;
border-top:1px solid rgba(255,255,255,.05)}
.chip{font-family:var(--mono);font-size:11.5px;padding:5px 9px;border-radius:8px;background:#0b0b0d;border:1px solid var(--line);
color:#c9c9d1;cursor:pointer;transition:border-color .15s,color .15s,background .15s}
.chip:hover{border-color:var(--line2);color:#fff;background:#15151a}
.preview-btn{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:999px;font-size:12.5px;font-weight:650;
border:1px solid var(--line);background:#ffffff0a;color:#dcdce2;cursor:pointer;transition:background .16s,border-color .16s,color .16s;box-shadow:none}
.preview-btn:hover{background:#ffffff14;border-color:var(--line2);color:#fff;transform:none;filter:none}
.copy-status{font-size:11.5px;color:var(--ok);min-height:0}
.no-results{display:none;text-align:center;padding:34px 20px;color:var(--muted)}
.no-results b{color:var(--text)}
.preview-modal{position:fixed;inset:0;z-index:80;display:grid;place-items:center;padding:20px;opacity:0;pointer-events:none;
background:rgba(4,6,12,.74);backdrop-filter:blur(9px);transition:opacity .2s}
.preview-modal[data-open=true]{opacity:1;pointer-events:auto}
.preview-panel{width:min(580px,100%);max-height:88vh;overflow:auto;border-radius:20px;padding:20px;
border:1px solid var(--line2);background:linear-gradient(180deg,#111114,#0a0a0c);
box-shadow:0 50px 100px -44px #000;transform:translateY(14px) scale(.985);transition:transform .24s cubic-bezier(.2,.7,.3,1)}
.preview-modal[data-open=true] .preview-panel{transform:none}
.preview-panel-head{display:flex;align-items:center;gap:10px;margin-bottom:16px}
.preview-panel-head h3{margin:0;font-size:15px;letter-spacing:0;text-transform:none;color:var(--text)}
.preview-close{margin-left:auto;width:32px;height:32px;padding:0;border-radius:10px;background:var(--surface-top);border:1px solid var(--line);color:var(--muted);font-size:16px;box-shadow:none;display:grid;place-items:center}
.preview-close:hover{filter:none;color:#fff;transform:none;background:var(--surface-raise)}
.dc{display:flex;gap:11px;padding:15px;border-radius:14px;background:#313338;color:#dbdee1;font-size:13.5px;text-align:left}
.dc-avatar{width:40px;height:40px;border-radius:50%;flex:none;display:grid;place-items:center;font-weight:800;color:#fff;
background:linear-gradient(140deg,#6d5efc,#a855f7 60%,#22d3ee)}
.dc-body{min-width:0;flex:1}
.dc-name{font-weight:700;color:#f2f3f5;font-size:14px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dc-app{background:#5865f2;color:#fff;font-size:9px;padding:1px 4px;border-radius:4px;font-weight:700;letter-spacing:.03em}
.dc-time{font-size:11px;color:#949ba4;font-weight:400}
.dc-embed{margin-top:7px;border-left:4px solid var(--cat,#6366f1);background:#2b2d31;border-radius:6px;padding:12px 14px}
.dc-embed h4{margin:0 0 6px;font-size:15px;color:#f2f3f5}
.dc-embed p{margin:0 0 8px;color:#dbdee1;line-height:1.5;font-size:13.5px}
.dc-field{margin:9px 0 0;font-size:12.5px;color:#b5bac1}
.dc-field b{display:block;color:#dbdee1;font-size:11.5px;letter-spacing:.02em;margin-bottom:3px}
.dc-field code{background:#1e1f22;border-color:#1e1f22;color:#c9cdd6;font-size:11.5px}
.dc-foot{margin-top:11px;padding-top:9px;border-top:1px solid rgba(255,255,255,.07);font-size:11px;color:#949ba4;display:flex;align-items:center;gap:6px}
.preview-note{margin:14px 2px 0;font-size:12px;color:var(--muted);display:flex;align-items:center;gap:7px}
.preview-note::before{content:"◇";color:#818cf8}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){*{animation-duration:.001s!important;animation-delay:0s!important;transition-duration:.001s!important}}
.setup-steps{counter-reset:step;list-style:none;padding:0;margin:0 0 18px}
.setup-steps li{position:relative;padding:0 0 16px 42px;color:var(--muted)}
.setup-steps li:before{counter-increment:step;content:counter(step);position:absolute;left:0;top:-2px;width:26px;height:26px;border-radius:50%;
display:grid;place-items:center;background:#ffffff14;border:1px solid var(--line2);color:#fff;font-weight:700;font-size:12.5px}
.setup-steps b{color:var(--text)}
.copyrow{display:flex;gap:8px;flex-wrap:wrap}
.copyrow input{flex:1;min-width:240px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px}
@media(max-width:820px){
/* Fixed blurred layers and 98 staggered card animations are the main source
   of scroll jank on phones, so keep the layout and drop them. */
.glow{display:none}
header.top{width:calc(100% - 20px);margin-top:8px;padding:7px 8px 7px 10px;gap:8px}
.top nav{display:none}
.top-actions .ghost{display:none}
.command{animation:none}
main{padding:22px 14px 70px}table{font-size:13px}
nav.tabs{flex-wrap:nowrap;overflow-x:auto;padding-bottom:10px}
nav.tabs a{white-space:nowrap}
}
/* ---- public site, styled after greed.best ---- */
.lp-band{position:relative;z-index:41;display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;
min-height:44px;padding:8px 16px;font-size:13px;color:var(--muted);background:var(--surface-top);
box-shadow:inset 0 1px 0 #ffffff17,inset 0 -1px 0 #ffffff0f}
.lp-band .tag{display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700;
background:#ffffff14;color:var(--text);box-shadow:inset 0 0 0 1px #ffffff1f}
.lp-band a{color:var(--text);font-weight:600;white-space:nowrap}
.lp{position:relative;z-index:1;max-width:none;padding:0;overflow:hidden}
.lp-hero{position:relative;max-width:1200px;margin:0 auto;padding:104px 24px 20px;text-align:center}
.lp-hero::before{content:"";position:absolute;inset:-120px -10% auto;height:780px;z-index:-1;pointer-events:none;
background:repeating-radial-gradient(circle at 50% 122%,transparent 0 34px,#ffffff09 34px 35px);
mask-image:radial-gradient(closest-side,#000,transparent 78%);
-webkit-mask-image:radial-gradient(closest-side,#000,transparent 78%)}
.lp-eyebrow{display:inline-flex;align-items:center;gap:8px;padding:5px 12px;border-radius:999px;font-size:12px;font-weight:600;
color:var(--muted);background:#ffffff0a;box-shadow:inset 0 0 0 1px var(--line);margin-bottom:26px}
.lp-eyebrow i{width:6px;height:6px;border-radius:50%;background:var(--ok);box-shadow:0 0 10px 1px rgba(126,226,168,.8)}
.lp-title{margin:0 auto 24px;max-width:1020px;font-size:clamp(38px,5.8vw,84px);line-height:1;letter-spacing:-.045em;
font-weight:700;color:#fff;text-wrap:balance}
.lp-mark{display:inline-block;padding:0 .13em .03em;margin:0 .02em;border-radius:.16em;background:#d8343f;color:#fff5e8;
box-shadow:inset 0 1px 0 #ffffff4d,inset 0 -2px 0 #00000033;transform:rotate(-1.2deg)}
.lp-sub{max-width:640px;margin:0 auto 30px;color:var(--muted);font-size:16.5px;line-height:1.6;text-wrap:pretty}
.lp-actions{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap}
.lp-actions .btn{height:50px;padding:0 24px;font-size:14.5px}
.lp-network{margin:44px auto 0;color:var(--subtle);font-size:13.5px}
.lp-network b{color:var(--text);font-weight:600}
.lp-railclip{margin-top:22px;overflow:hidden;
mask-image:linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent);
-webkit-mask-image:linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent)}
.lp-track{display:flex;gap:34px;width:max-content;animation:lp-crawl 64s linear infinite}
.lp-railclip:hover .lp-track{animation-play-state:paused}
@keyframes lp-crawl{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.lp-server{display:flex;align-items:center;gap:11px;padding:6px 14px 6px 6px;border-radius:999px;white-space:nowrap}
.lp-server img,.lp-server .ph{width:38px;height:38px;border-radius:50%;object-fit:cover;background:var(--surface-top);
display:grid;place-items:center;font-size:14px;font-weight:700;color:var(--muted);flex:none}
.lp-server b{display:block;font-size:13.5px;font-weight:600;color:var(--text)}
.lp-server span span{display:block;font-size:11.5px;color:var(--subtle)}
.lp-section{position:relative;max-width:1200px;margin:0 auto;padding:76px 24px 8px;scroll-margin-top:96px}
.lp-head{max-width:720px;margin:0 auto 38px;text-align:center}
.lp-head .orb{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;margin:0 auto 20px;font-size:22px;
background:var(--surface);box-shadow:inset 0 0 0 1px #ffffff1f,0 0 34px -12px #ffffff40}
.lp-head h2{margin:0 0 12px;font-size:clamp(27px,3.6vw,38px);line-height:1.12;letter-spacing:-.04em;font-weight:600}
.lp-head h2 .dim{color:var(--subtle)}
.lp-head p{margin:0;color:var(--muted);font-size:15px;line-height:1.6}
.lp-cards{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
.lp-card{position:relative;overflow:hidden;padding:28px;border-radius:34px;background:var(--surface);
box-shadow:inset 0 0 0 1px var(--line);transition:box-shadow .3s,transform .3s}
.lp-card:hover{transform:translateY(-3px);box-shadow:inset 0 0 0 1px var(--line-hi)}
.lp-card::after{content:"";position:absolute;left:-20%;right:-20%;bottom:-140px;height:240px;pointer-events:none;
background:radial-gradient(closest-side,var(--tint),transparent 72%);opacity:.28}
.lp-card-top{display:flex;align-items:center;gap:14px;margin-bottom:14px;position:relative}
.lp-card-ico{width:50px;height:50px;flex:none;border-radius:15px;display:grid;place-items:center;font-size:22px;
background:#0f0f12;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--tint) 40%,transparent),0 0 26px -14px var(--tint)}
.lp-card h3{margin:0;font-size:19px;font-weight:600;letter-spacing:-.02em;text-transform:none;color:var(--text)}
.lp-card p{position:relative;margin:0;font-size:14.5px;line-height:1.62;color:var(--muted)}
.lp-card p b{color:var(--text);font-weight:600}
.lp-card p .k{color:color-mix(in srgb,var(--tint) 72%,#fff);font-weight:600}
.lp-servers{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}
.lp-servers .lp-server{min-width:0;background:#09090b;box-shadow:inset 0 0 0 1px #ffffff0f;border-radius:18px}
.lp-servers .lp-server>span{min-width:0}
.lp-servers .lp-server b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lp-railclip .lp-server{max-width:340px}
.lp-mini{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(228px,1fr))}
.lp-mini>div{padding:18px 20px;border-radius:18px;background:#09090b;box-shadow:inset 0 0 0 1px #ffffff0f}
.lp-mini b{display:block;margin-bottom:4px;font-size:14px;font-weight:600}
.lp-mini span{font-size:13px;line-height:1.5;color:var(--subtle)}
.lp-cta-card{position:relative;display:flex;align-items:center;justify-content:space-between;gap:28px;flex-wrap:wrap;
padding:34px 38px;border-radius:28px;background:#09090b;box-shadow:inset 0 0 0 1px var(--line);overflow:hidden}
.lp-cta-card::before{content:"";position:absolute;inset:0;pointer-events:none;
background:radial-gradient(60% 120% at 10% 0%,#ffffff0f,transparent 60%)}
.lp-cta-card h2{margin:0 0 8px;font-size:clamp(26px,3.2vw,38px);letter-spacing:-.04em;font-weight:700}
.lp-cta-card p{margin:0;color:var(--muted);font-size:14.5px}
.lp-stack{display:flex;align-items:center;margin-bottom:14px}
.lp-stack img,.lp-stack .ph{width:30px;height:30px;border-radius:50%;object-fit:cover;border:2px solid #09090b;
background:var(--surface-top);display:grid;place-items:center;font-size:11px;color:var(--muted);margin-left:-8px;flex:none}
.lp-stack img:first-child,.lp-stack .ph:first-child{margin-left:0}
.lp-stack small{margin-left:12px;color:var(--subtle);font-size:12.5px}
.lp-foot{position:relative;z-index:1;max-width:1200px;margin:64px auto 0;padding:0 24px}
.lp-foot-grid{display:grid;gap:30px;grid-template-columns:1.1fr .85fr .85fr .85fr 1.1fr;
padding-top:44px;border-top:1px solid var(--line)}
.lp-foot-brand .logo{width:44px;height:44px;border-radius:14px;font-size:20px;margin-bottom:14px}
.lp-foot-brand p{margin:0;color:var(--subtle);font-size:13px;max-width:24ch;line-height:1.55}
.lp-foot-col h4{margin:0 0 14px;font-size:12.5px;font-weight:600;color:var(--muted)}
.lp-foot-col a{display:block;margin-bottom:9px;font-size:13.5px;color:var(--text)}
.lp-foot-col a:hover{text-decoration:none;opacity:.8}
.lp-foot-col a span{color:var(--subtle);font-size:11px;margin-left:5px}
.lp-foot-col .btn{margin-bottom:16px}
.lp-watermark{margin:56px 0 0;text-align:center;font-size:clamp(64px,13vw,180px);line-height:.8;font-weight:800;
letter-spacing:-.07em;color:transparent;background:linear-gradient(180deg,#ffffff14,#ffffff00 88%);
-webkit-background-clip:text;background-clip:text;user-select:none}
.lp-legal{margin-top:14px;padding:22px 0 34px;border-top:1px solid var(--line);display:flex;align-items:center;
justify-content:space-between;gap:16px;flex-wrap:wrap;font-size:12.5px;color:var(--subtle)}
.lp-legal nav{display:flex;gap:18px}
.lp-legal a{color:var(--muted)}
@media(max-width:900px){
.lp-foot-grid{grid-template-columns:repeat(2,1fr)}
.lp-hero{padding-top:64px}
.lp-section{padding-top:56px}
.lp-cta-card{padding:26px 22px}
}
/* ---- motion: spring curves, so hovers, presses and page loads settle
   like a damped spring instead of snapping. Hardware-friendly properties only. */
header.top{animation:header-in .72s var(--spring) both}
header.top nav>a,button,.btn,.user,.ghost,nav.tabs a{transition-timing-function:var(--spring-soft)}
header.top nav>a,button,.btn{
transition:transform .52s var(--spring),background .24s var(--ease-out),color .2s,
box-shadow .32s var(--ease-out),border-color .28s var(--ease-out),border-radius .3s var(--ease-out)}
header.top nav>a.on{box-shadow:inset 0 0 0 1px var(--line2),0 8px 20px -14px #000;animation:nav-set .5s var(--spring) both}
.user,.ghost{transition:transform .48s var(--spring),background .24s var(--ease-out),color .2s,box-shadow .3s var(--ease-out)}
.command,.guild,.lp-card,.lp-server,.card{
transition:transform .55s var(--spring),border-color .3s var(--ease-out),box-shadow .42s var(--ease-out)}
nav.tabs a{transition:transform .45s var(--spring),background .22s var(--ease-out),color .2s,border-color .22s}
nav.tabs a.active{animation:nav-set .46s var(--spring) both}
@media(hover:hover){
header.top nav>a:hover,button:hover,.btn:hover,.user:hover,.ghost:hover,nav.tabs a:hover{transform:translateY(-1px)}
header.top nav>a:hover{transform:translateY(-1px) scale(1.035)}
nav.tabs a:hover{transform:translateY(-1px)}
.command:hover,.guild:hover,.lp-card:hover{transform:translateY(-4px) scale(1.006)}
.lp-server:hover{transform:translateY(-2px)}
}
header.top nav>a:active,button:active,.btn:active,nav.tabs a:active{transform:translateY(0) scale(.95);transition-duration:.1s}
.command:active,.guild:active{transform:translateY(-1px) scale(.994);transition-duration:.12s}
@keyframes header-in{from{opacity:0;transform:translateY(-16px) scale(.99)}to{opacity:1;transform:none}}
@keyframes nav-set{from{transform:scale(.9)}to{transform:none}}
@media(hover:none){
header.top nav>a:hover,button:hover,.btn:hover,.command:hover,.guild:hover,.lp-card:hover,
.user:hover,.ghost:hover,nav.tabs a:hover{transform:none}
}
@media(max-width:640px){
header.top{position:sticky;top:0;width:100%;margin:0;padding:7px 12px;border-radius:0;gap:8px}
.brand{font-size:14.5px;min-width:0}
.logo{width:28px;height:28px;border-radius:9px;font-size:14px}
.top-actions{margin-left:auto;gap:6px;min-width:0}
.top-actions .ghost{display:none}
.top-actions>.btn,.top-actions .btn.small{padding:7px 11px;font-size:12.5px;white-space:nowrap;min-height:36px}
.user{padding:4px;max-width:none;min-height:40px;border-radius:999px}
.user .user-name{display:none}
.user img{width:28px;height:28px}
nav.tabs{scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch;scrollbar-width:none;
mask-image:linear-gradient(90deg,#000 calc(100% - 26px),transparent);
-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 26px),transparent)}
nav.tabs::-webkit-scrollbar{width:0;height:0;display:none}
nav.tabs a{scroll-snap-align:start;min-height:42px;display:inline-flex;align-items:center}
main{padding:20px 12px 64px}
h1{font-size:24px}
.card{padding:16px;border-radius:16px}
.stat{font-size:28px}
.command{padding:16px;border-radius:14px}
.command-grid,.guilds,.cols-2,.cols-3{grid-template-columns:1fr}
button,.btn{min-height:44px}
button.small,.btn.small{min-height:36px}
.lp-hero{padding:54px 16px 16px}
.lp-title{font-size:clamp(30px,9.2vw,40px);letter-spacing:-.035em}
.lp-sub{font-size:15px}
.lp-actions{flex-direction:column;align-items:stretch}
.lp-actions .btn{width:100%;justify-content:center}
.lp-section{padding:46px 16px 4px}
.lp-head h2{font-size:clamp(24px,7.4vw,30px)}
.lp-cards,.lp-mini,.lp-servers{grid-template-columns:1fr}
.lp-card{padding:22px;border-radius:26px}
.lp-cta-card{padding:22px 18px;border-radius:22px;gap:16px}
.lp-cta-card .btn,.lp-foot-col .btn{width:100%;justify-content:center}
.lp-foot{padding:0 16px}
.lp-foot-grid{grid-template-columns:1fr;gap:22px}
.lp-legal{flex-direction:column;align-items:flex-start}
.lp-watermark{font-size:clamp(46px,22vw,92px)}
.table-scroll{-webkit-overflow-scrolling:touch}
/* greed-style landing page (base) */
.greed-lp{min-height:100vh;background:#0c0c0e;color:#ececee;font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;position:relative;overflow:hidden;padding:20px 16px 60px}
.greed-lp .greed-stripes{position:fixed;inset:0;pointer-events:none;z-index:0;opacity:.35;background:repeating-linear-gradient(135deg,transparent 0 40px,rgba(239,68,68,.18) 40px 42px,transparent 42px 80px),repeating-linear-gradient(45deg,transparent 0 60px,rgba(34,197,94,.12) 60px 62px,transparent 62px 120px)}
.greed-nav{position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;max-width:420px;margin:0 auto 18px}
.greed-pill{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;background:#16161a;color:#fff;font-size:13px;font-weight:600;text-decoration:none;border:1px solid #2a2a30}
.greed-ribbon{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#ef4444;color:#fff;font-size:11px}
.greed-addlure{color:#fff;font-size:14px;font-weight:600;text-decoration:none;display:inline-flex;align-items:center;gap:6px}
.greed-card{position:relative;z-index:2;max-width:420px;margin:0 auto;background:#121216;border:1px solid #23232a;border-radius:24px;padding:18px 18px 24px;box-shadow:0 30px 80px -40px #000}
.greed-card-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
.greed-identity{display:flex;align-items:center;gap:10px}
.greed-avatar{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,#6366f1,#a855f7);color:#fff;font-weight:700;font-size:15px}
.greed-name{font-weight:700;font-size:16px;color:#fff}
.greed-burger{background:#1a1a20;border:1px solid #2a2a30;border-radius:12px;width:38px;height:38px;display:grid;place-items:center;gap:4px;padding:10px;cursor:pointer}
.greed-burger span{display:block;width:100%;height:2px;background:#fff;border-radius:2px}
.greed-hero{margin:8px 0 14px}
.greed-title{font-size:34px;line-height:1.05;font-weight:800;letter-spacing:-.03em;margin:0;color:#fff}
.greed-avatar-inline{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#6366f1,#a855f7);color:#fff;font-weight:700;font-size:13px;vertical-align:middle;margin:0 4px}
.greed-badge{display:inline-block;background:#ef4444;color:#fff;font-weight:800;padding:2px 10px;border-radius:10px;font-size:30px;vertical-align:middle}
.greed-sub{color:#a1a1aa;font-size:14px;line-height:1.55;margin:0 0 18px}
.greed-cta-wrap{display:flex;justify-content:center;margin:18px 0 12px}
.greed-cta{display:inline-flex;align-items:center;gap:10px;padding:13px 22px;border-radius:14px;background:#7c3aed;color:#fff;font-weight:700;font-size:15px;text-decoration:none;box-shadow:0 12px 30px -12px #7c3aed}
.greed-cta:hover{text-decoration:none;background:#6d28d9}
.greed-discord-icon{display:inline-grid;place-items:center}
.greed-meta{color:#71717a;font-size:12.5px;text-align:center;margin:4px 0 0}
.greed-meta b{color:#ececee}
.greed-menu-wrap{position:relative}
.greed-menu{position:absolute;right:0;top:46px;min-width:180px;background:#16161a;border:1px solid #2a2a30;border-radius:14px;padding:6px;z-index:50;box-shadow:0 20px 40px -20px #000}
.greed-menu[hidden]{display:none}
.greed-menu a{display:block;padding:9px 12px;border-radius:8px;color:#ececee;font-size:13.5px;font-weight:500;text-decoration:none}
.greed-menu a:hover{background:#ffffff0f;text-decoration:none}
/* greed-style landing page responsive fixes */
.greed-title{font-size:clamp(26px,8vw,34px)}
.greed-badge{font-size:clamp(22px,7vw,30px)}
.greed-cta{width:100%;justify-content:center}
.greed-nav{flex-wrap:wrap;gap:12px;justify-content:center}
.greed-card{padding:16px 14px 20px}
.greed-sub{font-size:13.5px}
.greed-meta{font-size:12px}
}
`;

// Served once from /app.css and cached by the browser. The version changes
// whenever the stylesheet changes, so a deploy never serves stale CSS.
export const DASHBOARD_CSS = CSS;
export const DASHBOARD_CSS_VERSION = createHash('sha256').update(CSS).digest('hex').slice(0, 12);

function nav({ user, loginUrl, active, invite }) {
  const link = (href, label, key) => `<a href="${href}"${active === key ? ' class="on"' : ''}>${label}</a>`;
  const primary = invite
    ? `<a class="btn small" href="${e(invite)}">Add to Discord</a>`
    : user
      ? `<a class="btn small" href="/dashboard">Open dashboard</a>`
      : `<a class="btn small" href="${e(loginUrl)}">Sign in</a>`;
  return `<header class="top">
    <a class="brand" href="/"><span class="logo">∿</span>SyntaxBot</a>
    <nav>
      ${link('/commands', 'Commands', 'commands')}
      ${link('/shop', 'Shop', 'shop')}
      ${user ? link('/dashboard', 'Servers', 'dashboard') : ''}
      ${user?.owner ? link('/admin', 'Owner', 'admin') : ''}
    </nav>
    <div class="top-actions">
      ${
        user
          ? `<a class="user" href="/dashboard"><img src="${e(user.avatar)}" alt=""> <span class="user-name">${e(user.username)}</span></a>
             <a href="/auth/logout" class="ghost">Sign out</a>`
          : `<a href="${e(loginUrl)}" class="ghost">Log in</a>`
      }
      ${primary}
    </div>
  </header>`;
}

export function layout({ title, user, loginUrl, body, active = '', flash = null, banner = '', footer = null, invite = null }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(title)} · SyntaxBot</title>
<meta name="description" content="Configure SyntaxBot — the Discord bot that learns how your server talks.">
<link rel="stylesheet" href="/app.css?v=${DASHBOARD_CSS_VERSION}">
</head>
<body>
<div class="glow" aria-hidden="true"></div>
${banner}
${nav({ user, loginUrl, active, invite })}
${body}
${footer ?? '<footer class="foot">SyntaxBot · self-hosted Discord bot · original implementation</footer>'}
</body>
</html>`;
}

export function flashBlock(flash) {
  if (!flash) return '';
  return `<div class="flash ${flash.type === 'error' ? 'error' : 'ok'}">${e(flash.message)}</div>`;
}

/** One feature card: icon tile, title, and copy with highlighted keywords. */
function landingCard({ icon, title, tint, body }) {
  return `<article class="lp-card" style="--tint:${tint}">
    <div class="lp-card-top"><span class="lp-card-ico" aria-hidden="true">${icon}</span><h3>${title}</h3></div>
    <p>${body}</p>
  </article>`;
}

function landingServer({ server, hidden = false }) {
  return `<div class="lp-server"${hidden ? ' aria-hidden="true"' : ''}>${
    server.icon
      ? `<img src="${e(server.icon)}" alt="" loading="lazy">`
      : `<span class="ph" aria-hidden="true">${e((server.name || '?').slice(0, 1).toUpperCase())}</span>`
  }<span><b>${e(server.name)}</b><span>${Number(server.members || 0).toLocaleString('en-US')} members</span></span></div>`;
}

function landingFooter({ user, loginUrl, invite, servers, members, rail }) {
  const column = (title, links) => `<div class="lp-foot-col"><h4>${title}</h4>${links
    .map(([label, href, note]) => `<a href="${e(href)}">${e(label)}${note ? `<span>${e(note)}</span>` : ''}</a>`)
    .join('')}</div>`;
  return `<footer class="lp-foot">
  <div class="lp-foot-grid">
    <div class="lp-foot-brand"><span class="logo" aria-hidden="true">∿</span><p>SyntaxBot · the self-hosted bot that runs your whole server, in one place.</p></div>
    ${column('Product', [['Commands', '/commands'], ['Shop', '/shop'], ['Dashboard', '/dashboard'], ['Owner panel', '/admin']])}
    ${column('Features', [['Moderation', '/#modules'], ['Levels & economy', '/#modules'], ['Giveaways', '/#community'], ['Everything else', '/#more']])}
    ${column('Account', [['Sign in', '/auth/login'], ['Status', '/healthz'], ['Server count', '/#servers']])}
    <div class="lp-foot-col"><h4>Community</h4>
      <a class="btn" href="${e(invite || (user ? '/dashboard' : loginUrl))}">${invite ? 'Add to Discord' : 'Open dashboard'}</a>
      <a href="/#servers">${servers.toLocaleString('en-US')} servers · ${members.toLocaleString('en-US')} members</a>
      ${rail.length ? `<a href="/#servers">Meet the servers →</a>` : ''}
    </div>
  </div>
  <p class="lp-watermark" aria-hidden="true">syntaxbot</p>
  <div class="lp-legal">
    <span>SyntaxBot is an independent, self-hosted Discord bot. Not affiliated with or endorsed by Discord Inc.</span>
    <nav><a href="/commands">Commands</a><a href="/shop">Shop</a><a href="/healthz">Status</a></nav>
  </div>
</footer>`;
}

export function landingPage({ user, loginUrl, stats, flash, loginStatus, invite = null, rail = [], network = null }) {
  const servers = Number(network?.servers ?? stats.guilds ?? 0);
  const members = Number(network?.members ?? 0);
  const joinHref = invite || (user ? '/dashboard' : loginUrl);
  const ctaLabel = invite ? 'Add to Discord' : user ? 'Open the dashboard' : 'Sign in with Discord';

  const body = `<main class="greed-lp">
  ${flashBlock(flash)}
  ${loginNotice(loginStatus)}

  <nav class="greed-nav">
    <a class="greed-pill" href="/commands"><span class="greed-ribbon" aria-hidden="true">★</span> New bot</a>
    <a class="greed-addlure" href="${e(joinHref)}">Add lure <span aria-hidden="true">-&gt;</span></a>
  </nav>

  <section class="greed-card">
    <header class="greed-card-head">
      <div class="greed-identity">
        <span class="greed-avatar" aria-hidden="true">S</span>
        <span class="greed-name">SyntaxBot</span>
      </div>
      <div class="greed-menu-wrap">
        <button class="greed-burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="greed-menu"><span></span><span></span><span></span></button>
        <div class="greed-menu" id="greed-menu" hidden>
          <a href="/commands">Commands</a>
          <a href="/shop">Shop</a>
          <a href="/dashboard">Dashboard</a>
          <a href="/admin">Owner panel</a>
          <a href="/auth/login">Sign in</a>
        </div>
      </div>
    </header>

    <div class="greed-hero">
      <h1 class="greed-title">
        SyntaxBot <span class="greed-avatar-inline" aria-hidden="true">S</span> is<br>
        Discord's<br>
        powerful<br>
        <span class="greed-badge">all-in-one</span> app
      </h1>
    </div>

    <p class="greed-sub">
      SyntaxBot handles moderation, levels, economy, giveaways, welcome and logging,
      so you can spend time with your community instead of managing it. Free to add and set up in a minute.
    </p>

    <div class="greed-cta-wrap">
      <a class="greed-cta" href="${e(joinHref)}">
        <span class="greed-discord-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M20.317 4.369a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.099.246.197.373.291a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03z"/></svg>
        </span>
        ${ctaLabel}
      </a>
    </div>

    <p class="greed-meta">Running in <b>${servers.toLocaleString('en-US')}</b> servers${members ? ` with <b>${members.toLocaleString('en-US')}</b> members` : ''}</p>
  </section>

  <div class="greed-stripes" aria-hidden="true"></div>
  <script>
  (() => {
    const burger = document.querySelector('.greed-burger');
    const menu = document.querySelector('#greed-menu');
    if (!burger || !menu) return;
    burger.addEventListener('click', () => {
      const open = menu.hasAttribute('hidden');
      if (open) menu.removeAttribute('hidden'); else menu.setAttribute('hidden', '');
      burger.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', (ev) => {
      if (!menu.contains(ev.target) && !burger.contains(ev.target)) {
        menu.setAttribute('hidden', '');
        burger.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { menu.setAttribute('hidden', ''); burger.setAttribute('aria-expanded', 'false'); }
    });
  })();
  </script>
</main>`;

  // Extra CSS for the greed-style landing, injected via a style tag in the body.
  const greedCss = `<style>
    .greed-lp{min-height:100vh;background:#0c0c0e;color:#ececee;font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;position:relative;overflow:hidden;padding:20px 16px 60px}
    .greed-lp .greed-stripes{position:fixed;inset:0;pointer-events:none;z-index:0;opacity:.35;background:
      repeating-linear-gradient(135deg,transparent 0 40px,rgba(239,68,68,.18) 40px 42px,transparent 42px 80px),
      repeating-linear-gradient(45deg,transparent 0 60px,rgba(34,197,94,.12) 60px 62px,transparent 62px 120px)}
    .greed-nav{position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;max-width:420px;margin:0 auto 18px}
    .greed-pill{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;background:#16161a;color:#fff;font-size:13px;font-weight:600;text-decoration:none;border:1px solid #2a2a30}
    .greed-ribbon{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#ef4444;color:#fff;font-size:11px}
    .greed-addlure{color:#fff;font-size:14px;font-weight:600;text-decoration:none;display:inline-flex;align-items:center;gap:6px}
    .greed-card{position:relative;z-index:2;max-width:420px;margin:0 auto;background:#121216;border:1px solid #23232a;border-radius:24px;padding:18px 18px 24px;box-shadow:0 30px 80px -40px #000}
    .greed-card-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
    .greed-identity{display:flex;align-items:center;gap:10px}
    .greed-avatar{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,#6366f1,#a855f7);color:#fff;font-weight:700;font-size:15px}
    .greed-name{font-weight:700;font-size:16px;color:#fff}
    .greed-burger{background:#1a1a20;border:1px solid #2a2a30;border-radius:12px;width:38px;height:38px;display:grid;place-items:center;gap:4px;padding:10px;cursor:pointer}
    .greed-burger span{display:block;width:100%;height:2px;background:#fff;border-radius:2px}
    .greed-hero{margin:8px 0 14px}
    .greed-title{font-size:34px;line-height:1.05;font-weight:800;letter-spacing:-.03em;margin:0;color:#fff}
    .greed-avatar-inline{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#6366f1,#a855f7);color:#fff;font-weight:700;font-size:13px;vertical-align:middle;margin:0 4px}
    .greed-badge{display:inline-block;background:#ef4444;color:#fff;font-weight:800;padding:2px 10px;border-radius:10px;font-size:30px;vertical-align:middle}
    .greed-sub{color:#a1a1aa;font-size:14px;line-height:1.55;margin:0 0 18px}
    .greed-cta-wrap{display:flex;justify-content:center;margin:18px 0 12px}
    .greed-cta{display:inline-flex;align-items:center;gap:10px;padding:13px 22px;border-radius:14px;background:#7c3aed;color:#fff;font-weight:700;font-size:15px;text-decoration:none;box-shadow:0 12px 30px -12px #7c3aed}
    .greed-cta:hover{text-decoration:none;background:#6d28d9}
    .greed-discord-icon{display:inline-grid;place-items:center}
    .greed-meta{color:#71717a;font-size:12.5px;text-align:center;margin:4px 0 0}
    .greed-meta b{color:#ececee}
  </style>`;

  const banner = ``;
  const footer = ``;
  return layout({ title: "Discord's powerful all-in-one app", user, loginUrl, body: greedCss + body, banner, footer, invite });
}

export function loginNotice(status) {
  if (!status || status.ok) return '';
  if (!status.checked) return '';
  return `<div class="flash error" style="display:block">
    <b>Dashboard sign-in is not ready yet.</b>
    <div style="margin:6px 0 8px">${e(status.problem || 'Discord rejected the login redirect.')}</div>
    <div class="muted" style="font-size:13px">One-time fix: open <a href="https://discord.com/developers/applications/${e(status.clientId || '')}/oauth2" target="_blank" rel="noreferrer">Developer Portal → OAuth2 → Redirects</a> and add <code>${e(status.redirectUri)}</code>, then reload this page.</div>
  </div>`;
}

export function loginSetupPage({ user, loginUrl, loginStatus, flash }) {
  const status = loginStatus || {};
  const body = `<main>
  ${flashBlock(flash)}
  <h1>Connect sign-in</h1>
  <p class="lead">Discord will only return people to a redirect URL that is registered on the bot's application. It cannot be set through the API, so this is a one-time step in the Developer Portal.</p>
  ${loginNotice(status)}
  <div class="grid cols-2">
    <div class="card">
      <h2>One-time setup</h2>
      <ol class="setup-steps">
        <li><b>Open the application.</b> Developer Portal → your app → <b>OAuth2</b>.</li>
        <li><b>Add the redirect.</b> Paste the URL below into <b>Redirects</b> and save.</li>
        <li><b>Reload this page.</b> Sign in with Discord becomes available immediately.</li>
      </ol>
      <label>Redirect URL to register</label>
      <div class="copyrow">
        <input id="redirect-uri" type="text" readonly value="${e(status.redirectUri || '')}">
        <button type="button" class="btn secondary" data-copy-redirect>Copy</button>
      </div>
      <p style="margin:16px 0 0">
        <a class="btn" href="https://discord.com/developers/applications/${e(status.clientId || '')}/oauth2" target="_blank" rel="noreferrer">Open OAuth2 settings</a>
      </p>
    </div>
    <div class="card">
      <h2>What the dashboard checked</h2>
      <table>
        <tr><td>Public URL</td><td><code>${e(status.publicUrl || '')}</code></td></tr>
        <tr><td>Callback</td><td><code>${e(status.redirectUri || '')}</code></td></tr>
        <tr><td>Registered URLs</td><td>${status.registered?.length ? status.registered.map((uri) => `<code>${e(uri)}</code>`).join('<br>') : '<span class="badge warn">none</span>'}</td></tr>
        <tr><td>Status</td><td>${status.ok ? '<span class="badge ok">ready</span>' : '<span class="badge warn">waiting for the redirect URL</span>'}</td></tr>
      </table>
      <p class="muted" style="margin:14px 0 0;font-size:12.5px">The bot keeps running while this is incomplete — only the web sign-in waits.</p>
    </div>
  </div>
</main>
<script>
(() => {
  const button = document.querySelector('[data-copy-redirect]');
  const input = document.querySelector('#redirect-uri');
  if (!button || !input) return;
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(input.value); } catch { input.select(); document.execCommand('copy'); }
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = 'Copy'; }, 1600);
  });
})();
</script>`;
  return layout({ title: 'Connect sign-in', user, loginUrl, body });
}

export function guildPicker({ user, loginUrl, guilds, botGuilds, flash }) {
  const cards = guilds
    .map((guild) => {
      const icon = guild.icon ? `<img src="${e(guild.icon)}" alt="">` : guild.name.slice(0, 2).toUpperCase();
      const present = botGuilds.has(guild.id);
      return `<a class="guild" href="/dashboard/${guild.id}">
        <span class="avatar">${icon}</span>
        <span style="flex:1"><b>${e(guild.name)}</b><br><small class="muted">${present ? 'bot is in this server' : 'bot not added yet'}</small></span>
        <span class="badge ${present ? 'ok' : 'warn'}">${present ? 'Ready' : 'Invite'}</span>
      </a>`;
    })
    .join('');
  const body = `<main>
  ${flashBlock(flash)}
  <h1>Choose a server</h1>
  <p class="lead">You can configure servers where you have <b>Manage Server</b>.</p>
  ${guilds.length ? `<section class="guilds">${cards}</section>` : `<div class="card"><b>No manageable servers found.</b><p class="muted">Either you do not have Manage Server anywhere, or Discord did not return your guild list. Try signing out and back in.</p></div>`}
</main>`;
  return layout({ title: 'Your servers', user, loginUrl, body });
}

export function tabs(guildId, active) {
  const items = [
    ['overview', 'Overview', `/dashboard/${guildId}`],
    ['commands', 'Commands', `/dashboard/${guildId}/commands`],
    ['settings', 'Settings', `/dashboard/${guildId}/settings`],
    ['channels', 'Channels', `/dashboard/${guildId}/channels`],
    ['automation', 'Automation', `/dashboard/${guildId}/automation`],
    ['welcome', 'Welcome', `/dashboard/${guildId}/welcome`],
    ['leveling', 'Leveling', `/dashboard/${guildId}/leveling`],
    ['leaderboards', 'Leaderboards', `/dashboard/${guildId}/leaderboards`],
    ['staff', 'Staff', `/dashboard/${guildId}/staff`],
    ['vouches', 'Vouches', `/dashboard/${guildId}/vouches`],
    ['moderation', 'Moderation', `/dashboard/${guildId}/moderation`],
    ['boosters', 'Boosters', `/dashboard/${guildId}/boosters`],
    ['filters', 'Filters', `/dashboard/${guildId}/filters`],
    ['stats', 'Statistics', `/dashboard/${guildId}/stats`],
    ['data', 'Data', `/dashboard/${guildId}/data`],
    ['premium', 'Premium', `/dashboard/${guildId}/premium`],
    ['rpg', 'RPG Control', `/dashboard/${guildId}/rpg`],
  ];
  return `<nav class="tabs">${items
    .map(([key, label, href]) => `<a href="${href}" class="${key === active ? 'active' : ''}">${label}</a>`)
    .join('')}</nav>`;
}

export function guildHeader(guild, { premium, premiumUntil, present }) {
  const icon = guild.icon ? `<img src="${e(guild.icon)}" alt="">` : e(guild.name.slice(0, 2).toUpperCase());
  return `<div style="display:flex;align-items:center;gap:14px;margin-bottom:18px">
    <span class="avatar" style="width:52px;height:52px">${icon}</span>
    <div><h1 style="margin:0">${e(guild.name)}</h1>
    <div class="muted" style="font-size:13px">ID ${guild.id} ${premium ? '· <span class="badge premium">Premium</span>' : '· <span class="badge">Free</span>'} ${present ? '' : '· <span class="badge warn">bot not in server</span>'}</div></div>
  </div>`;
}

export function overviewPage({ user, loginUrl, guild, guildMeta, settings, stats, daily, channels, premium, limits, flash, botPresent }) {
  const chart = barChart(daily);
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'overview')}
  ${botPresent ? '' : `<div class="flash error">The bot is not in this server. <a href="${e(guildMeta.invite)}">Add it</a>, then reload this page.</div>`}
  <section class="grid cols-3" style="margin-bottom:16px">
    <div class="card"><div class="stat">${stats.messages.toLocaleString('en-US')}</div><div class="stat-label">messages learned</div></div>
    <div class="card"><div class="stat">${stats.transitions.toLocaleString('en-US')}</div><div class="stat-label">text transitions</div></div>
    <div class="card"><div class="stat">${stats.images.toLocaleString('en-US')}</div><div class="stat-label">images collected</div></div>
  </section>
  <section class="grid cols-2">
    <div class="card">
      <h2>Last 14 days</h2>
      ${chart}
      <p class="muted" style="font-size:12.5px;margin:10px 0 0">Blue = messages learned, purple = generations published.</p>
    </div>
    <div class="card">
      <h2>Current setup</h2>
      <table>
        <tr><td>Learning</td><td>${settings.read_enabled ? '<span class="badge ok">on</span>' : '<span class="badge">off</span>'}</td></tr>
        <tr><td>Automatic generation</td><td>${settings.autogen_enabled ? '<span class="badge ok">on</span>' : '<span class="badge">off</span>'}</td></tr>
        <tr><td>Post every</td><td>${settings.autogen_every} messages</td></tr>
        <tr><td>Timer</td><td>${settings.interval_min ? `${settings.interval_min}–${settings.interval_max || settings.interval_min} min` : 'off'}</td></tr>
        <tr><td>Channels in automation</td><td>${channels}</td></tr>
        <tr><td>Generation types</td><td>${escapeList(settings.autogen_types)}</td></tr>
        <tr><td>Language</td><td>${settings.language}</td></tr>
        <tr><td>Premium</td><td>${premium ? `until ${new Date(settings.premium_until * 1000).toLocaleDateString()}` : 'free plan'}</td></tr>
      </table>
      <p style="margin:16px 0 0"><a class="btn small secondary" href="/dashboard/${guild.id}/settings">Edit settings</a></p>
    </div>
  </section>
</main>`;
  return layout({ title: guild.name, user, loginUrl, body });
}

export function settingsPage({ user, loginUrl, guild, settings, premium, limits, flash, botPresent }) {
  const typeOptions = limits.autogenTypes;
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'settings')}
  <form method="post" action="/dashboard/${guild.id}/settings" class="grid cols-2">
    <div class="card">
      <h2>General</h2>
      <div class="field"><label>Language</label>
        <select name="language">
          <option value="en" ${settings.language === 'en' ? 'selected' : ''}>English</option>
          <option value="ru" ${settings.language === 'ru' ? 'selected' : ''}>Русский</option>
        </select>
      </div>
      <div class="field"><label>Legacy prefix (leave empty to disable)</label>
        <input type="text" name="prefix" maxlength="3" value="${e(settings.prefix || '')}" placeholder="!">
        <small class="muted">Enables typed commands such as <code>!gen</code> next to slash commands.</small>
      </div>
      <div class="field"><label>Messages between automatic posts</label>
        <input type="number" name="autogen_every" min="${limits.minAutogenEvery}" max="10000" value="${settings.autogen_every}">
        <small class="muted">Minimum on your plan: ${limits.minAutogenEvery}</small>
      </div>
      <div class="row">
        <div class="field"><label>Timer minimum (minutes)</label>
          <input type="number" name="interval_min" min="0" max="1440" value="${settings.interval_min}"></div>
        <div class="field"><label>Timer maximum</label>
          <input type="number" name="interval_max" min="0" max="1440" value="${settings.interval_max}"></div>
      </div>
      <small class="muted">Minimum timer on your plan: ${limits.minIntervalMinutes} minutes. Set both to 0 to disable the timer.</small>
    </div>
    <div class="card">
      <h2>Behaviour</h2>
      <label class="check"><input type="checkbox" name="read_enabled" value="1" ${settings.read_enabled ? 'checked' : ''}><span>Learn from messages</span></label>
      <label class="check"><input type="checkbox" name="autogen_enabled" value="1" ${settings.autogen_enabled ? 'checked' : ''}><span>Automatic generation</span></label>
      <label class="check"><input type="checkbox" name="mentions_enabled" value="1" ${settings.mentions_enabled ? 'checked' : ''}><span>Allow mentions in generated output</span></label>
      <label class="check"><input type="checkbox" name="links_enabled" value="1" ${settings.links_enabled ? 'checked' : ''}><span>Allow links in generated output</span></label>
      <h3 style="margin-top:20px">Generation types</h3>
      ${typeOptions
        .map(
          (type) => `<label class="check"><input type="checkbox" name="types" value="${type}" ${settings.autogen_types.includes(type) ? 'checked' : ''}><span>${type}</span></label>`,
        )
        .join('')}
      <p style="margin:18px 0 0"><button type="submit">Save changes</button></p>
    </div>
  </form>
</main>`;
  return layout({ title: `Settings · ${guild.name}`, user, loginUrl, body });
}

export function channelsPage({ user, loginUrl, guild, channels, overrides, premium, limits, flash, botPresent }) {
  const rows = channels
    .map((channel) => {
      const override = overrides.find((row) => row.channel_id === channel.id) || {};
      return `<tr>
        <td><b>#${e(channel.name)}</b><br><small class="muted">${channel.id}</small></td>
        <td>
          <form method="post" action="/dashboard/${guild.id}/channels/${channel.id}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <input type="hidden" name="name" value="${e(channel.name)}">
            <label class="check" style="margin:0;padding:6px 10px"><input type="checkbox" name="read_enabled" value="1" ${override.read_enabled !== 0 ? 'checked' : ''}><span>Read</span></label>
            <label class="check" style="margin:0;padding:6px 10px"><input type="checkbox" name="autogen_enabled" value="1" ${override.autogen_enabled === 1 ? 'checked' : ''}><span>Auto</span></label>
            <input type="number" name="autogen_every" min="0" max="10000" value="${override.autogen_every ?? ''}" placeholder="every N" style="width:110px">
            <button class="btn small secondary" type="submit">Save</button>
          </form>
        </td>
      </tr>`;
    })
    .join('');

  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'channels')}
  <div class="card" style="margin-bottom:16px">
    <h2>Per-channel configuration</h2>
    <p class="muted" style="margin-top:0">Read = learn messages. Auto = include in automatic generation (${limits.maxAutogenChannels} channels max on your plan). Channel overrides win over server defaults.</p>
    ${
      channels.length
        ? `<table><thead><tr><th>Channel</th><th>Configuration</th></tr></thead><tbody>${rows}</tbody></table>`
        : `<p class="muted">No text channels found. ${botPresent ? '' : 'Add the bot to this server first.'}</p>`
    }
  </div>
</main>`;
  return layout({ title: `Channels · ${guild.name}`, user, loginUrl, body });
}

export function automationPage({ user, loginUrl, guild, settings, activeChannels, premium, limits, flash, botPresent }) {
  const events = [
    ['member_join', 'When a member joins'],
    ['member_leave', 'When a member leaves'],
    ['boost', 'When someone boosts the server'],
    ['daily', 'Once a day'],
  ];
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'automation')}
  <form method="post" action="/dashboard/${guild.id}/automation" class="grid cols-2">
    <div class="card">
      <h2>Automation switches</h2>
      <label class="check"><input type="checkbox" name="autogen_enabled" value="1" ${settings.autogen_enabled ? 'checked' : ''}><span>Automatic generation</span></label>
      <label class="check"><input type="checkbox" name="randomize_interval" value="1" ${settings.randomize_interval ? 'checked' : ''}><span>Randomise the timer between min and max</span></label>
      <div class="row" style="margin-top:14px">
        <div class="field"><label>Timer min (minutes)</label><input type="number" name="interval_min" min="0" max="1440" value="${settings.interval_min}"></div>
        <div class="field"><label>Timer max</label><input type="number" name="interval_max" min="0" max="1440" value="${settings.interval_max}"></div>
      </div>
      <div class="field"><label>Messages between posts</label><input type="number" name="autogen_every" min="${limits.minAutogenEvery}" max="10000" value="${settings.autogen_every}"></div>
      <h3 style="margin-top:18px">Event triggers</h3>
      ${events
        .map(
          ([value, label]) => `<label class="check"><input type="checkbox" name="events" value="${value}" ${settings.event_types.includes(value) ? 'checked' : ''}><span>${label}</span></label>`,
        )
        .join('')}
      <p style="margin:18px 0 0"><button type="submit">Save automation</button></p>
    </div>
    <div class="card">
      <h2>Active channels</h2>
      <p class="muted" style="margin-top:0">Automatic posts go to the channels you enable below. ${activeChannels.length}/${limits.maxAutogenChannels} in use.</p>
      ${
        activeChannels.length
          ? `<table>${activeChannels
              .map(
                (channel) => `<tr><td>#${e(channel.name)}</td><td style="text-align:right"><form method="post" action="/dashboard/${guild.id}/automation/channels/${channel.id}">
                  <input type="hidden" name="action" value="remove">
                  <button class="btn small danger" type="submit">Remove</button></form></td></tr>`,
              )
              .join('')}</table>`
          : '<p class="muted">No channels yet.</p>'
      }
      <p class="muted" style="font-size:12.5px">Add channels on the <a href="/dashboard/${guild.id}/channels">Channels</a> tab by ticking “Auto”.</p>
    </div>
  </form>
</main>`;
  return layout({ title: `Automation · ${guild.name}`, user, loginUrl, body });
}

export function filtersPage({ user, loginUrl, guild, filters, premium, limits, flash, botPresent }) {
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'filters')}
  <div class="grid cols-2">
    <div class="card">
      <h2>Add a filter</h2>
      <p class="muted" style="margin-top:0">Messages containing a filtered word are ignored while learning. ${filters.length}/${limits.maxFilters} used.</p>
      <form method="post" action="/dashboard/${guild.id}/filters">
        <input type="hidden" name="action" value="add">
        <div class="field"><label>Word</label><input type="text" name="word" maxlength="40" required></div>
        <button type="submit">Add filter</button>
      </form>
    </div>
    <div class="card">
      <h2>Current filters</h2>
      ${
        filters.length
          ? `<table>${filters
              .map(
                (word) => `<tr><td><code>${e(word)}</code></td><td style="text-align:right">
                <form method="post" action="/dashboard/${guild.id}/filters"><input type="hidden" name="action" value="remove"><input type="hidden" name="word" value="${e(word)}">
                <button class="btn small secondary" type="submit">Remove</button></form></td></tr>`,
              )
              .join('')}</table>`
          : '<p class="muted">No filters yet.</p>'
      }
    </div>
  </div>
</main>`;
  return layout({ title: `Filters · ${guild.name}`, user, loginUrl, body });
}

export function statsPage({ user, loginUrl, guild, settings, stats, daily, premium, flash, botPresent }) {
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'stats')}
  <div class="grid cols-3" style="margin-bottom:16px">
    <div class="card"><div class="stat">${stats.messages.toLocaleString('en-US')}</div><div class="stat-label">messages stored</div></div>
    <div class="card"><div class="stat">${stats.channels}</div><div class="stat-label">channels learned</div></div>
    <div class="card"><div class="stat">${stats.transitions.toLocaleString('en-US')}</div><div class="stat-label">markov transitions</div></div>
  </div>
  <div class="card" style="margin-bottom:16px">
    <h2>Activity, last 14 days</h2>
    ${barChart(daily, { tall: true })}
    <table style="margin-top:18px">
      <thead><tr><th>Day</th><th>Learned</th><th>Generated</th><th>Commands</th></tr></thead>
      <tbody>${daily.length ? daily.map((row) => `<tr><td>${row.day}</td><td>${row.learned}</td><td>${row.generated}</td><td>${row.commands}</td></tr>`).join('') : '<tr><td colspan="4" class="muted">No activity recorded yet.</td></tr>'}</tbody>
    </table>
  </div>
  <div class="card">
    <h2>Quality tips</h2>
    <ul class="muted" style="margin:0;padding-left:18px;line-height:1.8">
      <li>Around 500+ learned messages per channel is where output starts sounding like the server.</li>
      <li>Exclude meme and bot channels so the chain focuses on real conversation.</li>
      <li>Different channels keep separate patterns — enable automation where the vibe fits.</li>
      <li>Use filters for words that should never appear in generated text.</li>
    </ul>
  </div>
</main>`;
  return layout({ title: `Statistics · ${guild.name}`, user, loginUrl, body });
}

export function premiumPage({ user, loginUrl, guild, settings, premium, limits, freeLimits, flash, botPresent }) {
  const rows = [
    ['Generation cooldown', `${freeLimits.cooldownSeconds}s`, `${limits.cooldownSeconds}s`],
    ['Automatic channels', freeLimits.maxAutogenChannels, limits.maxAutogenChannels],
    ['Minimum timer', `${freeLimits.minIntervalMinutes} min`, `${limits.minIntervalMinutes} min`],
    ['Messages between posts', freeLimits.minAutogenEvery, limits.minAutogenEvery],
    ['Word filters', freeLimits.maxFilters, limits.maxFilters],
    ['Generation types', freeLimits.autogenTypes.length, limits.autogenTypes.length],
    ['Emoji tile images', '—', 'yes'],
  ];
  const body = `<main>
  ${flashBlock(flash)}
  ${guildHeader(guild, { premium, present: botPresent })}
  ${tabs(guild.id, 'premium')}
  <div class="grid cols-2">
    <div class="card">
      <h2>${premium ? 'Premium is active' : 'Free plan'}</h2>
      <p class="muted" style="margin-top:0">${premium ? `Active until ${new Date(settings.premium_until * 1000).toLocaleDateString()}.` : 'The free plan includes every command, the text engine, all image styles from commands, and up to 3 automatic channels.'}</p>
      <table><thead><tr><th>Feature</th><th>Free</th><th>Premium</th></tr></thead>
      <tbody>${rows.map(([name, free, pro]) => `<tr><td>${name}</td><td>${free}</td><td><b>${pro}</b></td></tr>`).join('')}</tbody></table>
    </div>
    <div class="card">
      <h2>Activate a key</h2>
      <p class="muted" style="margin-top:0">Premium keys are issued by the bot operator. Paste a key to extend this server.</p>
      <form method="post" action="/dashboard/${guild.id}/premium/redeem">
        <div class="field"><label>Premium key</label><input type="text" name="key" required maxlength="80" placeholder="SB-XXXX-XXXX-XXXX"></div>
        <button type="submit">Activate premium</button>
      </form>
      <p class="muted" style="font-size:12.5px;margin-bottom:0">Self-hosting? Mint keys with <code>npm run premium-key</code>.</p>
    </div>
  </div>
</main>`;
  return layout({ title: `Premium · ${guild.name}`, user, loginUrl, body });
}

function formatUptime(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function adminPage({
  user,
  loginUrl,
  keys,
  flash,
  stats,
  owners = [],
  ownerOnly = [],
  commands = [],
  adminUserIds = [],
  bot = null,
}) {
  const rows = keys
    .map(
      (key) => `<tr><td><code>${e(key.key)}</code></td><td>${key.duration_days}d</td><td>${key.redeemed_at ? `redeemed by ${e(key.redeemed_guild || '')}` : '<span class="badge ok">unused</span>'}</td><td>${new Date(key.created_at * 1000).toLocaleDateString()}</td></tr>`,
    )
    .join('');
  const ownerRows = owners
    .map(
      (owner) => `<tr><td>${e(owner.id)}</td><td>${owner.source === 'env' ? '<span class="badge">BOT_OWNER_IDS</span>' : '<span class="badge ok">added</span>'}</td><td style="text-align:right">${
        owner.source === 'env'
          ? ''
          : `<form method="post" action="/admin/owners"><input type="hidden" name="action" value="remove"><input type="hidden" name="user_id" value="${e(owner.id)}"><button class="btn small danger" type="submit">Remove</button></form>`
      }</td></tr>`,
    )
    .join('');
  const ownerOnlySet = new Set(ownerOnly);
  const commandRows = commands
    .map(
      (command) => `<label class="check"><input type="checkbox" name="commands" value="${e(command.name)}" ${ownerOnlySet.has(command.name) ? 'checked' : ''} ${command.name === 'botowner' ? 'disabled checked' : ''}><span><code>/${e(command.name)}</code> — ${e(command.description || '')}</span></label>`,
    )
    .join('');
  const guardedNote = ownerOnlySet.has('botowner')
    ? ''
    : '<p class="muted" style="font-size:12.5px">Saving adds <code>/botowner</code> back — it must stay owner-only so the list cannot be edited by someone who is not an owner.</p>';
  const body = `<main>
  ${flashBlock(flash)}
  <h1>Owner panel</h1>
  <p class="lead">Everything an instance owner needs: bot health, owners, premium keys and which commands stay owner-only.</p>
  <section class="grid cols-3" style="margin-bottom:16px">
    <div class="card">
      <h3>Bot status</h3>
      <p style="margin:0 0 4px"><b>${e(bot ? bot.tag : 'not connected')}</b></p>
      <p class="muted" style="margin:0;font-size:13px">${bot ? `${bot.guilds} server${bot.guilds === 1 ? '' : 's'} · ${bot.ping === null ? 'no gateway ping' : `${bot.ping} ms`}` : 'No gateway client in this process'}</p>
      <p class="muted" style="margin:6px 0 0;font-size:13px">Uptime ${e(formatUptime(bot?.uptimeSeconds))}</p>
    </div>
    <div class="card">
      <h3>Instance totals</h3>
      <p class="stat" style="font-size:24px;margin:0">${stats.guilds} <span class="stat-label">servers</span></p>
      <p class="muted" style="margin:6px 0 0;font-size:13px">${stats.messages.toLocaleString('en-US')} messages learned<br>${stats.generated.toLocaleString('en-US')} generations published</p>
    </div>
    <div class="card">
      <h3>Access</h3>
      <p class="muted" style="margin:0;font-size:13px">${owners.length} bot owner${owners.length === 1 ? '' : 's'}<br>${ownerOnlySet.size} owner-only command${ownerOnlySet.size === 1 ? '' : 's'}<br>${adminUserIds.length} ADMIN_USER_IDS operator${adminUserIds.length === 1 ? '' : 's'}</p>
      <p class="muted" style="margin:6px 0 0;font-size:12.5px">${adminUserIds.length ? `Operators: ${adminUserIds.map((id) => e(id)).join(', ')}` : 'No extra ADMIN_USER_IDS configured.'}</p>
    </div>
  </section>
  <div class="grid cols-2" style="margin-bottom:16px">
    <div class="card">
      <h2>Owner-only commands</h2>
      <p class="muted">Only bot owners can run the commands ticked below. Everyone else gets “restricted to the bot owner”. <code>/premium redeem</code> always stays available to server managers.</p>
      ${commands.length
        ? `<form method="post" action="/admin/commands">
            <div class="checklist">${commandRows}</div>
            ${guardedNote}
            <p style="margin:14px 0 0"><button type="submit">Save owner-only commands</button></p>
          </form>`
        : '<p class="muted">No commands are registered in this process.</p>'}
    </div>
    <div class="card">
      <h2>Bot owners</h2>
      <p class="muted" style="margin-top:0">Owners may run the owner-only commands and open this panel. Accounts from <code>BOT_OWNER_IDS</code> are permanent.</p>
    <form method="post" action="/admin/owners" style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin-bottom:14px">
      <div class="field" style="flex:1;min-width:220px;margin:0"><label>Discord user ID</label><input type="text" name="user_id" maxlength="32" placeholder="123456789012345678" required></div>
      <button type="submit">Add owner</button>
    </form>
      ${owners.length ? `<table><thead><tr><th>Account</th><th>Source</th><th></th></tr></thead><tbody>${ownerRows}</tbody></table>` : '<p class="muted">No owners configured.</p>'}
    </div>
  </div>
  <div class="grid cols-2">
    <div class="card">
      <h2>Mint a premium key</h2>
      <form method="post" action="/admin/keys">
        <div class="field"><label>Duration (days)</label><input type="number" name="days" min="1" max="3650" value="30"></div>
        <div class="field"><label>Note (optional)</label><input type="text" name="note" maxlength="120" placeholder="for @community"></div>
        <button type="submit">Create key</button>
      </form>
    </div>
    <div class="card">
      <h2>Recent keys</h2>
      ${keys.length ? `<table><thead><tr><th>Key</th><th>Days</th><th>Status</th><th>Created</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">No keys yet.</p>'}
    </div>
  </div>
</main>`;
  return layout({ title: 'Owner panel', user, loginUrl, body });
}

export function errorPage({ user, loginUrl, title, message, status }) {
  const body = `<main><h1>${status || ''} ${e(title)}</h1><p class="lead">${e(message)}</p><p><a class="btn" href="/dashboard">Back to the dashboard</a></p></main>`;
  return layout({ title, user, loginUrl, body });
}

function escapeList(values) {
  return values?.length ? values.map((value) => e(value)).join(', ') : '—';
}

export function barChart(rows, { tall = false } = {}) {
  const days = rows.length ? rows : [];
  if (!days.length) return '<p class="muted">No data yet.</p>';
  const width = 720;
  const height = tall ? 220 : 170;
  const pad = 26;
  const max = Math.max(4, ...days.map((row) => Math.max(row.learned, row.generated)));
  const step = (width - pad * 2) / days.length;
  const barW = Math.max(6, step / 3.2);
  const bars = days
    .map((row, index) => {
      const x = pad + index * step;
      const learnedH = Math.round(((height - 40) * row.learned) / max);
      const generatedH = Math.round(((height - 40) * row.generated) / max);
      return `<g>
        <rect x="${x}" y="${height - 24 - learnedH}" width="${barW}" height="${learnedH}" rx="3" fill="#5865f2"></rect>
        <rect x="${x + barW + 3}" y="${height - 24 - generatedH}" width="${barW}" height="${generatedH}" rx="3" fill="#a855f7"></rect>
        <text x="${x}" y="${height - 8}" fill="#6b7589" font-size="9">${row.day.slice(5)}</text>
      </g>`;
    })
    .join('');
  return `<svg class="chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Activity chart">${bars}</svg>`;
}
