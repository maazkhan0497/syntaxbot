import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
const W = 1392, H = 752;
const OUT = path.resolve('assets/rank/cards');
fs.mkdirSync(OUT, { recursive: true });
function rng(seed) {
let s = seed >>> 0;
return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function hexPath(ctx, fill) { ctx.fillStyle = fill; ctx.fill(); }
function glow(ctx, x, y, r, inner, outer = 'rgba(0,0,0,0)') {
const g = ctx.createRadialGradient(x, y, 0, x, y, r);
g.addColorStop(0, inner); g.addColorStop(1, outer);
ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}
function stars(ctx, rnd, n, x0, y0, x1, y1, colors = ['#ffffff']) {
for (let i = 0; i < n; i++) {
const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0);
const r = 0.6 + rnd() * 2.1;
ctx.globalAlpha = 0.35 + rnd() * 0.65;
ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
if (r > 2) {
ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.7;
ctx.beginPath(); ctx.moveTo(x - r * 3, y); ctx.lineTo(x + r * 3, y);
ctx.moveTo(x, y - r * 3); ctx.lineTo(x, y + r * 3); ctx.stroke();
}
}
ctx.globalAlpha = 1;
}
function bokeh(ctx, rnd, n, x0, y0, x1, y1, color, maxR = 40) {
for (let i = 0; i < n; i++) {
const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0), r = 4 + rnd() * maxR;
glow(ctx, x, y, r, color, 'rgba(0,0,0,0)');
}
}
function petal(ctx, x, y, s, rot, color) {
ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = color;
ctx.beginPath(); ctx.moveTo(0, 0);
ctx.quadraticCurveTo(s * 0.8, -s * 0.55, s * 1.5, 0);
ctx.quadraticCurveTo(s * 0.8, s * 0.55, 0, 0); ctx.fill(); ctx.restore();
}
function bubble(ctx, x, y, r, c1 = 'rgba(255,190,235,0.55)', c2 = 'rgba(180,220,255,0.30)') {
const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.05, x, y, r);
g.addColorStop(0, 'rgba(255,255,255,0.95)');
g.addColorStop(0.22, c1); g.addColorStop(0.72, c2);
g.addColorStop(0.95, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0.08)');
ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(1, r * 0.035); ctx.stroke();
ctx.fillStyle = 'rgba(255,255,255,0.8)';
ctx.beginPath(); ctx.ellipse(x - r * 0.38, y - r * 0.42, r * 0.2, r * 0.12, -0.6, 0, Math.PI * 2); ctx.fill();
}
function frame(ctx, metalA, metalB, accent) {
const grad = ctx.createLinearGradient(0, 0, W, H);
grad.addColorStop(0, metalA); grad.addColorStop(0.5, metalB); grad.addColorStop(1, metalA);
ctx.strokeStyle = grad; ctx.lineWidth = 10;
ctx.strokeRect(12, 12, W - 24, H - 24);
ctx.strokeStyle = accent; ctx.lineWidth = 2;
ctx.strokeRect(30, 30, W - 60, H - 60);
// corner ornaments
for (const [cx, cy] of [[30, 30], [W - 30, 30], [30, H - 30], [W - 30, H - 30]]) {
ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = grad; ctx.fillStyle = grad; ctx.lineWidth = 3;
ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.stroke();
ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
for (let k = 0; k < 4; k++) {
ctx.rotate(Math.PI / 2);
ctx.beginPath(); ctx.moveTo(18, 0); ctx.quadraticCurveTo(42, -14, 58, 0); ctx.quadraticCurveTo(42, 14, 18, 0); ctx.fill();
}
ctx.restore();
}
}
function leftFade(ctx, fromX = 500, width = 170) {
const g = ctx.createLinearGradient(fromX - width, 0, fromX + width, 0);
g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.45, 'rgba(0,0,0,0.86)'); g.addColorStop(1, 'rgba(0,0,0,0)');
ctx.fillStyle = g; ctx.fillRect(fromX - width, 0, width * 2, H);
}
function baseCanvas() {
const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');
ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
return { canvas, ctx };
}
function clipRight(ctx) {
ctx.save(); ctx.beginPath(); ctx.rect(480, 0, W - 480, H); ctx.clip();
}
function finish(ctx, canvas, name, metalA, metalB, accent, fadeX = 520) {
ctx.restore();
leftFade(ctx, fadeX);
frame(ctx, metalA, metalB, accent);
const buf = canvas.toBuffer('image/jpeg', 82);
fs.writeFileSync(path.join(OUT, name), buf);
console.log(name, buf.length);
}
{
const { canvas, ctx } = baseCanvas(); const rnd = rng(11); clipRight(ctx);
let g = ctx.createLinearGradient(480, 0, W, H);
g.addColorStop(0, '#ffb7dd'); g.addColorStop(0.45, '#e7b5ff'); g.addColorStop(1, '#a9dcff');
ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
bokeh(ctx, rnd, 26, 650, 60, 1360, 720, 'rgba(255,255,255,0.55)', 70);
// clouds
for (const [x, y, r] of [[1230, 690, 220], [1080, 730, 180], [1330, 560, 170], [820, 720, 160]]) glow(ctx, x, y, r, 'rgba(255,240,250,0.95)', 'rgba(255,200,240,0)');
// ribbons
ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 12; ctx.lineCap = 'round';
ctx.beginPath(); ctx.moveTo(700, 610); ctx.bezierCurveTo(900, 520, 1080, 700, 1290, 600); ctx.stroke();
ctx.strokeStyle = 'rgba(255,170,220,0.6)'; ctx.lineWidth = 5;
ctx.beginPath(); ctx.moveTo(690, 590); ctx.bezierCurveTo(900, 500, 1080, 680, 1300, 580); ctx.stroke();
// bubbles
for (const [x, y, r] of [[1000, 360, 150], [1260, 300, 105], [1130, 520, 78], [880, 470, 56], [1340, 470, 48], [900, 200, 44], [760, 330, 32]]) bubble(ctx, x, y, r);
stars(ctx, rnd, 50, 560, 70, 1350, 690, ['#ffffff', '#ffe4f5']);
// top bow
ctx.save(); ctx.translate(1180, 100); ctx.fillStyle = '#ffc4e3'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 5;
ctx.beginPath(); ctx.ellipse(-95, 0, 95, 55, -0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
ctx.beginPath(); ctx.ellipse(95, 0, 95, 55, 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
ctx.beginPath(); ctx.arc(0, 0, 32, 0, Math.PI * 2); ctx.fillStyle = '#ffe4f2'; ctx.fill(); ctx.stroke();
ctx.restore();
finish(ctx, canvas, 'bubble-gum.jpg', '#ffe2f2', '#f3b7dc', '#ff9ed0');
}
{
const { canvas, ctx } = baseCanvas(); const rnd = rng(22); clipRight(ctx);
let g = ctx.createLinearGradient(0, 0, 0, H);
g.addColorStop(0, '#3a1030'); g.addColorStop(0.45, '#c04a77'); g.addColorStop(0.78, '#ff9aa9'); g.addColorStop(1, '#ffd6a0');
ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
glow(ctx, 1120, 330, 210, 'rgba(255,240,190,0.95)', 'rgba(255,170,120,0)');
ctx.fillStyle = 'rgba(255,245,215,0.95)'; ctx.beginPath(); ctx.arc(1120, 330, 105, 0, Math.PI * 2); ctx.fill();
// mountain bands
for (const [c, y, amp] of [['rgba(70,20,55,0.8)', 520, 60], ['rgba(45,12,38,0.9)', 600, 80]]) {
ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(480, H);
for (let x = 480; x <= W; x += 40) ctx.lineTo(x, y + Math.sin(x / 130) * amp * 0.3 + Math.sin(x / 47) * amp * 0.15);
ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
}
// pagoda silhouette
ctx.fillStyle = '#2a0c24';
for (let i = 0; i < 4; i++) {
const by = 560 - i * 52, bw = 120 - i * 18;
ctx.beginPath(); ctx.moveTo(920 - bw / 2 - 24, by); ctx.quadraticCurveTo(920, by - 26, 920 + bw / 2 + 24, by);
ctx.lineTo(920 + bw / 2 - 10, by + 14); ctx.lineTo(920 - bw / 2 + 10, by + 14); ctx.closePath(); ctx.fill();
ctx.fillRect(920 - bw / 2 + 18, by + 14, bw - 36, 38);
}
ctx.fillRect(914, 330, 12, 80);
// branches and blossoms
ctx.strokeStyle = '#1d0718'; ctx.lineCap = 'round';
for (const [x1, y1, x2, y2, x3, y3, w] of [[1392, 90, 1200, 170, 1020, 150, 16], [1392, 250, 1230, 300, 1090, 380, 10], [1392, 480, 1260, 530, 1180, 600, 7]]) {
ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(x2, y2, x3, y3); ctx.stroke();
}
for (let i = 0; i < 260; i++) {
const x = 600 + rnd() * 780, y = 40 + rnd() * 380;
if (rnd() < 0.6) {
const r = 3 + rnd() * 7;
ctx.fillStyle = ['#ffd0e0', '#ff9fc4', '#fff0f6', '#ff6fa8'][Math.floor(rnd() * 4)];
for (let k = 0; k < 5; k++) { const a = k * 1.2566; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, r * 0.7, r * 0.45, a, 0, Math.PI * 2); ctx.fill(); }
ctx.fillStyle = '#ffe58a'; ctx.beginPath(); ctx.arc(x, y, r * 0.25, 0, Math.PI * 2); ctx.fill();
}
}
for (let i = 0; i < 70; i++) petal(ctx, 520 + rnd() * 820, rnd() * H, 5 + rnd() * 8, rnd() * Math.PI * 2, ['rgba(255,190,215,0.85)', 'rgba(255,230,240,0.8)', 'rgba(255,140,185,0.75)'][Math.floor(rnd() * 3)]);
finish(ctx, canvas, 'sakura-dream.jpg', '#ffd7a8', '#ff8fb0', '#ff9ec7');
}
{
const { canvas, ctx } = baseCanvas(); const rnd = rng(33); clipRight(ctx);
let g = ctx.createRadialGradient(1100, 330, 40, 1100, 330, 720);
g.addColorStop(0, '#fff3c4'); g.addColorStop(0.12, '#f2c96a'); g.addColorStop(0.32, '#5b4a9c'); g.addColorStop(0.65, '#161a45'); g.addColorStop(1, '#05060f');
ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
stars(ctx, rnd, 220, 520, 20, 1380, 740, ['#ffffff', '#ffe9b0', '#cfd8ff']);
// rays
ctx.save(); ctx.translate(1100, 330);
for (let i = 0; i < 24; i++) {
ctx.rotate(Math.PI / 12); ctx.fillStyle = i % 2 ? 'rgba(255,235,170,0.14)' : 'rgba(255,255,255,0.07)';
ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(680, -26); ctx.lineTo(680, 26); ctx.closePath(); ctx.fill();
}
ctx.restore();
// halo
ctx.strokeStyle = 'rgba(255,225,150,0.95)'; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(1100, 330, 150, 0, Math.PI * 2); ctx.stroke();
ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(1100, 330, 168, 0, Math.PI * 2); ctx.stroke();
// wings
ctx.save(); ctx.translate(1100, 420);
for (const dir of [-1, 1]) {
for (let f = 0; f < 9; f++) {
const a = (dir === -1 ? Math.PI : 0) + dir * (0.25 + f * 0.17);
const len = 300 - f * 16;
ctx.save(); ctx.rotate(a);
const wg = ctx.createLinearGradient(0, 0, len, 0);
wg.addColorStop(0, 'rgba(255,255,255,0.96)'); wg.addColorStop(0.7, 'rgba(255,228,160,0.85)'); wg.addColorStop(1, 'rgba(255,190,90,0.25)');
ctx.fillStyle = wg; ctx.beginPath(); ctx.moveTo(0, 0);
ctx.quadraticCurveTo(len * 0.5, -26 - f * 1.5, len, -4); ctx.quadraticCurveTo(len * 0.55, 22, 0, 16); ctx.closePath(); ctx.fill();
ctx.restore();
}
}
// radiant core figure silhouette
ctx.fillStyle = 'rgba(255,252,235,0.95)';
ctx.beginPath(); ctx.ellipse(0, -90, 34, 42, 0, 0, Math.PI * 2); ctx.fill();
ctx.beginPath(); ctx.moveTo(-44, -42); ctx.quadraticCurveTo(0, -70, 44, -42); ctx.lineTo(86, 150); ctx.quadraticCurveTo(0, 190, -86, 150); ctx.closePath(); ctx.fill();
ctx.restore();
bokeh(ctx, rnd, 30, 560, 40, 1360, 720, 'rgba(255,240,190,0.5)', 28);
finish(ctx, canvas, 'starlight-seraph.jpg', '#fff0c2', '#d8b25c', '#ffd76a');
}
{
const { canvas, ctx } = baseCanvas(); const rnd = rng(44); clipRight(ctx);
let g = ctx.createLinearGradient(0, 0, 0, H);
g.addColorStop(0, '#041226'); g.addColorStop(0.5, '#0f3b63'); g.addColorStop(1, '#7ad7f5');
ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
// aurora ribbons
for (const [y, col] of [[140, 'rgba(120,255,230,0.30)'], [220, 'rgba(140,170,255,0.28)'], [300, 'rgba(190,130,255,0.22)']]) {
ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(480, y);
for (let x = 480; x <= W; x += 30) ctx.lineTo(x, y + Math.sin(x / 170 + y) * 55);
for (let x = W; x >= 480; x -= 30) ctx.lineTo(x, y + 110 + Math.sin(x / 140 + y) * 40);
ctx.closePath(); ctx.fill();
}
stars(ctx, rnd, 120, 520, 20, 1380, 380, ['#ffffff', '#bff4ff']);
// ice palace
ctx.fillStyle = 'rgba(18,58,96,0.9)';
for (const [x, w, h] of [[760, 70, 300], [850, 90, 390], [970, 110, 470], [1110, 90, 390], [1230, 70, 310]]) {
ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x, H - h); ctx.lineTo(x + w / 2, H - h - 90); ctx.lineTo(x + w, H - h); ctx.lineTo(x + w, H); ctx.closePath(); ctx.fill();
}
for (const x of [760, 850, 970, 1110, 1230]) glow(ctx, x + 45, H - 220, 55, 'rgba(160,240,255,0.45)', 'rgba(0,0,0,0)');
// ice spikes foreground
ctx.fillStyle = 'rgba(190,240,255,0.82)';
for (let i = 0; i < 16; i++) {
const x = 540 + i * 58 + (i % 3) * 10, h = 60 + rnd() * 150, w = 22 + rnd() * 26;
ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x - w / 2, H - h * 0.4); ctx.lineTo(x, H - h); ctx.lineTo(x + w / 2, H - h * 0.4); ctx.closePath(); ctx.fill();
}
// snow
for (let i = 0; i < 170; i++) { ctx.fillStyle = `rgba(255,255,255,${0.35 + rnd() * 0.55})`; ctx.beginPath(); ctx.arc(540 + rnd() * 820, rnd() * H, 1 + rnd() * 2.4, 0, Math.PI * 2); ctx.fill(); }
// snowflake
ctx.save(); ctx.translate(1290, 130); ctx.strokeStyle = 'rgba(210,250,255,0.9)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
for (let i = 0; i < 6; i++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -56); ctx.moveTo(0, -24); ctx.lineTo(-14, -36); ctx.moveTo(0, -24); ctx.lineTo(14, -36); ctx.moveTo(0, -42); ctx.lineTo(-10, -52); ctx.moveTo(0, -42); ctx.lineTo(10, -52); ctx.stroke(); }
ctx.restore();
finish(ctx, canvas, 'frost-throne.jpg', '#e6fbff', '#7fc9e8', '#7fd8ff');
}
{
const { canvas, ctx } = baseCanvas(); const rnd = rng(55); clipRight(ctx);
let g = ctx.createLinearGradient(0, 0, W, H);
g.addColorStop(0, '#03170f'); g.addColorStop(0.5, '#0c4a2e'); g.addColorStop(1, '#4fbf7a');
ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
// mist layers
for (let i = 0; i < 5; i++) bokeh(ctx, rnd, 4, 600, 380 + i * 50, 1360, 520 + i * 50, 'rgba(160,255,200,0.22)', 160);
// forest silhouettes
ctx.fillStyle = 'rgba(4,26,16,0.9)';
for (let i = 0; i < 28; i++) {
const x = 500 + i * 34, h = 140 + rnd() * 230;
ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x - 34, H - h * 0.45); ctx.lineTo(x - 16, H - h * 0.55); ctx.lineTo(x, H - h); ctx.lineTo(x + 16, H - h * 0.55); ctx.lineTo(x + 34, H - h * 0.45); ctx.closePath(); ctx.fill();
}
// dragon coils
const coil = (cx, cy, s, col) => {
ctx.strokeStyle = col; ctx.lineCap = 'round';
ctx.lineWidth = 56; ctx.beginPath(); ctx.arc(cx, cy, 200 * s, -0.3, 2.1); ctx.stroke();
ctx.lineWidth = 44; ctx.beginPath(); ctx.arc(cx + 60 * s, cy - 150 * s, 140 * s, 2.0, 5.0); ctx.stroke();
ctx.lineWidth = 34; ctx.beginPath(); ctx.arc(cx - 30 * s, cy - 250 * s, 92 * s, 0.2, 3.0); ctx.stroke();
};
coil(1060, 470, 1, 'rgba(8,52,32,0.95)');
// scales highlight
ctx.save(); ctx.strokeStyle = 'rgba(90,230,150,0.65)'; ctx.lineWidth = 5;
for (let k = 0; k < 16; k++) { const a = 0.2 + k * 0.22; const x = 1060 + Math.cos(a) * 200, y = 470 + Math.sin(a) * 200; ctx.beginPath(); ctx.arc(x, y, 16, 0.2, 2.6); ctx.stroke(); }
ctx.restore();
// dragon head
ctx.save(); ctx.translate(1160, 150); ctx.fillStyle = '#0a3d27';
ctx.beginPath(); ctx.moveTo(-70, 20); ctx.quadraticCurveTo(-20, -70, 80, -30); ctx.quadraticCurveTo(150, -10, 160, 40); ctx.lineTo(60, 55); ctx.quadraticCurveTo(-10, 80, -70, 20); ctx.closePath(); ctx.fill();
// horns
ctx.beginPath(); ctx.moveTo(-40, -20); ctx.lineTo(-90, -130); ctx.lineTo(-20, -50); ctx.closePath(); ctx.fill();
ctx.beginPath(); ctx.moveTo(0, -45); ctx.lineTo(-10, -150); ctx.lineTo(35, -60); ctx.closePath(); ctx.fill();
// eye
glow(ctx, 75, 4, 32, 'rgba(140,255,120,0.95)', 'rgba(0,0,0,0)');
ctx.fillStyle = '#d8ff70'; ctx.beginPath(); ctx.ellipse(75, 4, 15, 9, -0.2, 0, Math.PI * 2); ctx.fill();
ctx.fillStyle = '#0a0a0a'; ctx.beginPath(); ctx.ellipse(78, 4, 4, 8, -0.2, 0, Math.PI * 2); ctx.fill();
ctx.restore();
// glowing orb
glow(ctx, 880, 340, 120, 'rgba(130,255,170,0.75)', 'rgba(0,0,0,0)');
ctx.fillStyle = 'rgba(210,255,225,0.95)'; ctx.beginPath(); ctx.arc(880, 340, 26, 0, Math.PI * 2); ctx.fill();
// fireflies
for (let i = 0; i < 90; i++) { const x = 540 + rnd() * 820, y = 100 + rnd() * 600; glow(ctx, x, y, 8 + rnd() * 8, 'rgba(190,255,140,0.85)', 'rgba(0,0,0,0)'); }
// leaves
for (let i = 0; i < 30; i++) petal(ctx, 560 + rnd() * 700, rnd() * H, 12 + rnd() * 10, rnd() * Math.PI * 2, 'rgba(70,190,110,0.6)');
finish(ctx, canvas, 'emerald-dragon.jpg', '#d9ffd0', '#3fa765', '#3ddc84');
}
{
const { canvas, ctx } = baseCanvas(); const rnd = rng(66); clipRight(ctx);
let g = ctx.createRadialGradient(1120, 360, 30, 1120, 360, 680);
g.addColorStop(0, '#fff3b0'); g.addColorStop(0.16, '#ffbe3d'); g.addColorStop(0.42, '#e4501f'); g.addColorStop(0.7, '#6e1410'); g.addColorStop(1, '#1a0505');
ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
ctx.fillStyle = 'rgba(255,245,200,0.95)'; ctx.beginPath(); ctx.arc(1120, 360, 120, 0, Math.PI * 2); ctx.fill();
// phoenix wings
ctx.save(); ctx.translate(1120, 400);
for (const dir of [-1, 1]) {
for (let f = 0; f < 10; f++) {
const a = (dir === -1 ? Math.PI : 0) + dir * (0.18 + f * 0.15);
const len = 340 - f * 14;
ctx.save(); ctx.rotate(a);
const wg = ctx.createLinearGradient(0, 0, len, 0);
const cols = ['#fff4b8', '#ffd05a', '#ff8b2b', '#ff4d22', '#b81d14'];
wg.addColorStop(0, cols[Math.min(4, f % 5)]); wg.addColorStop(1, 'rgba(120,10,0,0.15)');
ctx.fillStyle = wg; ctx.beginPath(); ctx.moveTo(0, 0);
ctx.quadraticCurveTo(len * 0.5, -30, len, -6 - f * 1.2); ctx.quadraticCurveTo(len * 0.55, 18, 0, 18); ctx.closePath(); ctx.fill();
ctx.restore();
}
}
// body + head + tail
ctx.fillStyle = '#ffd45e';
ctx.beginPath(); ctx.ellipse(0, 0, 46, 78, 0, 0, Math.PI * 2); ctx.fill();
ctx.beginPath(); ctx.arc(0, -102, 30, 0, Math.PI * 2); ctx.fill();
ctx.fillStyle = '#ff7a1f'; ctx.beginPath(); ctx.moveTo(22, -112); ctx.lineTo(64, -96); ctx.lineTo(24, -88); ctx.closePath(); ctx.fill();
ctx.fillStyle = '#3a0a0a'; ctx.beginPath(); ctx.arc(8, -108, 5, 0, Math.PI * 2); ctx.fill();
for (let i = 0; i < 7; i++) {
ctx.save(); ctx.translate(-16 + i * 5, 70); ctx.rotate(-0.25 + i * 0.08);
const tg = ctx.createLinearGradient(0, 0, 0, 240);
tg.addColorStop(0, 'rgba(255,210,90,0.95)'); tg.addColorStop(1, 'rgba(255,70,20,0)');
ctx.fillStyle = tg; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.quadraticCurveTo(-20 + i * 6, 130, 0, 250); ctx.quadraticCurveTo(20 + i * 4, 120, 10, 0); ctx.closePath(); ctx.fill();
ctx.restore();
}
ctx.restore();
// embers
for (let i = 0; i < 150; i++) { const x = 540 + rnd() * 820, y = rnd() * H; glow(ctx, x, y, 4 + rnd() * 10, `rgba(255,${120 + Math.floor(rnd() * 100)},40,${0.5 + rnd() * 0.5})`, 'rgba(0,0,0,0)'); }
finish(ctx, canvas, 'solar-phoenix.jpg', '#ffe6a8', '#e8682d', '#ff8a3d');
}
{
const { canvas, ctx } = baseCanvas(); const rnd = rng(77); clipRight(ctx);
let g = ctx.createLinearGradient(0, 0, 0, H);
g.addColorStop(0, '#06041a'); g.addColorStop(0.45, '#1c1552'); g.addColorStop(0.75, '#2a6d84'); g.addColorStop(1, '#071a2a');
ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
// lightning
ctx.strokeStyle = 'rgba(190,170,255,0.85)'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
ctx.beginPath(); ctx.moveTo(860, 40); ctx.lineTo(840, 110); ctx.lineTo(870, 110); ctx.lineTo(845, 200); ctx.lineTo(880, 200); ctx.lineTo(860, 280); ctx.stroke();
glow(ctx, 855, 150, 150, 'rgba(160,140,255,0.35)', 'rgba(0,0,0,0)');
// storm clouds
bokeh(ctx, rnd, 18, 560, 20, 1360, 260, 'rgba(80,60,150,0.35)', 130);
// moon
glow(ctx, 1240, 150, 170, 'rgba(190,220,255,0.5)', 'rgba(0,0,0,0)');
ctx.fillStyle = 'rgba(225,235,255,0.95)'; ctx.beginPath(); ctx.arc(1240, 150, 72, 0, Math.PI * 2); ctx.fill();
ctx.fillStyle = 'rgba(35,30,80,0.9)'; ctx.beginPath(); ctx.arc(1212, 128, 64, 0, Math.PI * 2); ctx.fill();
// ocean
ctx.fillStyle = 'rgba(8,36,64,0.9)'; ctx.fillRect(480, 520, W, H - 520);
// tentacles
const tentacle = (x0, y0, x1, y1, x2, y2, x3, y3, w, col) => {
ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineWidth = w;
ctx.beginPath(); ctx.moveTo(x0, y0); ctx.bezierCurveTo(x1, y1, x2, y2, x3, y3); ctx.stroke();
};
for (const [a, b, c, d, e, f, g2, h, w, col] of [
[1080, 600, 860, 380, 1180, 260, 990, 190, 62, '#3c1f6e'],
[1120, 600, 1300, 430, 1040, 330, 1260, 260, 54, '#4d2887'],
[1000, 600, 760, 520, 1120, 440, 900, 420, 44, '#32195e'],
[1180, 610, 1340, 580, 1180, 500, 1320, 430, 38, '#5a3099'],
]) {
tentacle(a, b, c, d, e, f, g2, h, w + 14, 'rgba(10,5,25,0.8)');
tentacle(a, b, c, d, e, f, g2, h, w, col);
// suckers
const sx = g2, sy = h;
for (let k = 0; k < 5; k++) { glow(ctx, sx - 10 + k * 14, sy + 8 + k * 9, 13, 'rgba(200,170,255,0.8)', 'rgba(0,0,0,0)'); }
}
// glowing eye
glow(ctx, 1090, 560, 150, 'rgba(130,240,255,0.35)', 'rgba(0,0,0,0)');
ctx.fillStyle = '#f4f7ff'; ctx.beginPath(); ctx.ellipse(1090, 560, 66, 54, 0, 0, Math.PI * 2); ctx.fill();
ctx.fillStyle = '#d4ff3c'; ctx.beginPath(); ctx.ellipse(1090, 560, 30, 44, 0, 0, Math.PI * 2); ctx.fill();
ctx.fillStyle = '#081018'; ctx.beginPath(); ctx.ellipse(1090, 560, 12, 40, 0, 0, Math.PI * 2); ctx.fill();
// waves foreground
ctx.fillStyle = 'rgba(20,70,100,0.75)';
ctx.beginPath(); ctx.moveTo(480, H);
for (let x = 480; x <= W; x += 20) ctx.lineTo(x, 690 + Math.sin(x / 90) * 18);
ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
// bubbles
for (let i = 0; i < 55; i++) { const x = 540 + rnd() * 820, y = 300 + rnd() * 420, r = 2 + rnd() * 7; ctx.strokeStyle = 'rgba(180,240,255,0.65)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); }
finish(ctx, canvas, 'abyss-kraken.jpg', '#d9d0ff', '#6c55b8', '#b07cff');
}
{
const { canvas, ctx } = baseCanvas(); const rnd = rng(88); clipRight(ctx);
let g = ctx.createLinearGradient(0, 0, 0, H);
g.addColorStop(0, '#08011a'); g.addColorStop(0.55, '#1c0438'); g.addColorStop(1, '#05010f');
ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
// neon sun
glow(ctx, 1100, 300, 300, 'rgba(255,60,210,0.5)', 'rgba(0,0,0,0)');
ctx.fillStyle = 'rgba(255,110,220,0.9)'; ctx.beginPath(); ctx.arc(1100, 300, 150, 0, Math.PI * 2); ctx.fill();
for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(28,4,56,0.9)'; ctx.fillRect(930, 250 + i * 28, 340, 8 + i * 1.6); }
// skyline
for (let layer = 0; layer < 2; layer++) {
const base = layer === 0 ? 'rgba(18,6,44,0.9)' : 'rgba(8,2,22,0.96)';
ctx.fillStyle = base;
let x = 500;
while (x < W) {
const bw = 38 + rnd() * 70, bh = 120 + rnd() * 320;
ctx.fillRect(x, H - bh, bw, bh);
if (layer === 0) {
for (let wy = H - bh + 16; wy < H - 20; wy += 24) for (let wx = x + 8; wx < x + bw - 8; wx += 16) {
if (rnd() < 0.45) { ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,60,200,0.85)' : 'rgba(60,230,255,0.85)'; ctx.fillRect(wx, wy, 7, 11); }
}
ctx.fillStyle = base;
}
x += bw + 6;
}
}
// neon slash arc
ctx.save(); ctx.lineCap = 'round';
const arc = (color, width, off) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.shadowColor = color; ctx.shadowBlur = 28; ctx.beginPath(); ctx.arc(1080, 520, 330 + off, -2.3, -0.8); ctx.stroke(); };
arc('rgba(255,40,200,0.85)', 12, 0); arc('rgba(80,240,255,0.9)', 7, -22);
ctx.restore();
// samurai silhouette
ctx.fillStyle = '#03010a';
ctx.beginPath(); ctx.ellipse(1180, 360, 46, 52, 0, 0, Math.PI * 2); ctx.fill();
ctx.fillRect(1152, 300, 56, 26);
ctx.beginPath(); ctx.moveTo(1140, 290); ctx.lineTo(1210, 244); ctx.lineTo(1218, 258); ctx.lineTo(1150, 304); ctx.closePath(); ctx.fill();
ctx.beginPath(); ctx.moveTo(1090, 470); ctx.quadraticCurveTo(1180, 380, 1270, 470); ctx.lineTo(1320, 700); ctx.lineTo(1050, 700); ctx.closePath(); ctx.fill();
// katana
ctx.strokeStyle = 'rgba(220,250,255,0.95)'; ctx.lineWidth = 7; ctx.shadowColor = 'rgba(80,240,255,0.9)'; ctx.shadowBlur = 20;
ctx.beginPath(); ctx.moveTo(1080, 520); ctx.lineTo(900, 220); ctx.stroke();
ctx.shadowBlur = 0;
// rain
ctx.strokeStyle = 'rgba(180,220,255,0.35)'; ctx.lineWidth = 2;
for (let i = 0; i < 120; i++) { const x = 520 + rnd() * 850, y = rnd() * H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 10, y + 34); ctx.stroke(); }
finish(ctx, canvas, 'neon-samurai.jpg', '#ff9cf0', '#5ce6ff', '#ff4fd8');
}
{
const { canvas, ctx } = baseCanvas(); const rnd = rng(99); clipRight(ctx);
let g = ctx.createLinearGradient(0, 0, W, H);
g.addColorStop(0, '#041a22'); g.addColorStop(0.45, '#0d5a66'); g.addColorStop(1, '#0a2a40');
ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
// palace arches
ctx.strokeStyle = 'rgba(230,190,90,0.5)'; ctx.lineWidth = 8;
for (const x of [760, 1000, 1240]) {
ctx.beginPath(); ctx.moveTo(x - 90, H); ctx.lineTo(x - 90, 230); ctx.quadraticCurveTo(x, 100, x + 90, 230); ctx.lineTo(x + 90, H); ctx.stroke();
}
// peacock tail fan
const cx = 1080, cy = 620;
for (let i = 0; i < 15; i++) {
const a = -Math.PI + 0.18 + i * (Math.PI - 0.36) / 14;
const len = 310 + (i % 3) * 45;
const fx = cx + Math.cos(a) * len, fy = cy + Math.sin(a) * len;
ctx.strokeStyle = 'rgba(60,200,180,0.85)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(fx, fy); ctx.stroke();
const cols = ['#0b8f86', '#16c2a8', '#e6c05a', '#156a9c', '#0a3f5c'];
for (let k = 0; k < 4; k++) {
ctx.fillStyle = cols[k]; ctx.beginPath(); ctx.ellipse(fx + Math.cos(a) * k * 5, fy + Math.sin(a) * k * 5, 38 - k * 7, 24 - k * 4, a + Math.PI / 2, 0, Math.PI * 2); ctx.fill();
}
ctx.fillStyle = '#062c38'; ctx.beginPath(); ctx.ellipse(fx, fy, 15, 10, a + Math.PI / 2, 0, Math.PI * 2); ctx.fill();
}
// peacock body
ctx.fillStyle = '#0a4f7a'; ctx.beginPath(); ctx.ellipse(cx, cy, 62, 94, 0.1, 0, Math.PI * 2); ctx.fill();
ctx.fillStyle = '#0c5f8f'; ctx.beginPath(); ctx.arc(cx - 12, cy - 122, 34, 0, Math.PI * 2); ctx.fill();
ctx.fillStyle = '#e6c05a'; ctx.beginPath(); ctx.moveTo(cx - 38, cy - 130); ctx.lineTo(cx - 82, cy - 118); ctx.lineTo(cx - 38, cy - 110); ctx.closePath(); ctx.fill();
ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx - 24, cy - 130, 6, 0, Math.PI * 2); ctx.fill();
ctx.fillStyle = '#05060a'; ctx.beginPath(); ctx.arc(cx - 25, cy - 130, 3, 0, Math.PI * 2); ctx.fill();
// gold dust
for (let i = 0; i < 90; i++) { const x = 540 + rnd() * 820, y = rnd() * H; glow(ctx, x, y, 4 + rnd() * 8, 'rgba(255,220,130,0.8)', 'rgba(0,0,0,0)'); }
finish(ctx, canvas, 'royal-peacock.jpg', '#ffedbd', '#c9a24a', '#2fd6c8');
}
{
const { canvas, ctx } = baseCanvas(); const rnd = rng(110); clipRight(ctx);
let g = ctx.createLinearGradient(0, 0, W, H);
g.addColorStop(0, '#080218'); g.addColorStop(0.5, '#2c0e5e'); g.addColorStop(1, '#701f6e');
ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
const nebula = (x, y, r, c1, c2) => {
const ng = ctx.createRadialGradient(x, y, 0, x, y, r);
ng.addColorStop(0, c1); ng.addColorStop(0.5, c2); ng.addColorStop(1, 'rgba(0,0,0,0)');
ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
};
nebula(1120, 320, 380, 'rgba(255,110,220,0.55)', 'rgba(90,30,180,0.25)');
nebula(880, 520, 320, 'rgba(90,160,255,0.45)', 'rgba(40,10,120,0.2)');
nebula(1300, 560, 280, 'rgba(255,180,110,0.35)', 'rgba(100,20,120,0.15)');
stars(ctx, rnd, 320, 520, 20, 1380, 740, ['#ffffff', '#ffd9f4', '#c5d8ff', '#fff2b0']);
// planets
const planet = (x, y, r, c1, c2, ring = false) => {
if (ring) { ctx.save(); ctx.translate(x, y); ctx.rotate(-0.35); ctx.strokeStyle = 'rgba(255,225,180,0.75)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.8, r * 0.5, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
const pg = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
pg.addColorStop(0, c1); pg.addColorStop(1, c2);
ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
};
planet(1240, 230, 78, '#ffd9a0', '#b34a7e', true);
planet(960, 140, 30, '#d8f0ff', '#3a6ec2');
planet(830, 560, 48, '#ffd0f0', '#7a369c');
planet(1340, 560, 24, '#fff0b8', '#c27a36');
// shooting stars
for (let i = 0; i < 7; i++) {
const x = 620 + rnd() * 520, y = 60 + rnd() * 300, len = 80 + rnd() * 130;
const sg = ctx.createLinearGradient(x, y, x + len, y - len * 0.55);
sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(1, 'rgba(255,255,255,0.95)');
ctx.strokeStyle = sg; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y - len * 0.55); ctx.stroke();
}
// goddess silhouette
ctx.save(); ctx.translate(1080, 400);
glow(ctx, 0, -20, 220, 'rgba(255,220,255,0.45)', 'rgba(0,0,0,0)');
ctx.fillStyle = 'rgba(20,8,46,0.92)';
ctx.beginPath(); ctx.arc(0, -110, 34, 0, Math.PI * 2); ctx.fill();
ctx.beginPath(); ctx.moveTo(-34, -76); ctx.quadraticCurveTo(0, -98, 34, -76); ctx.quadraticCurveTo(110, 30, 70, 170); ctx.lineTo(-70, 170); ctx.quadraticCurveTo(-110, 30, -34, -76); ctx.closePath(); ctx.fill();
ctx.strokeStyle = 'rgba(255,225,160,0.85)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(0, -112, 52, 16, 0, 0, Math.PI * 2); ctx.stroke();
// constellation halo dots
for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; const x = Math.cos(a) * 130, y = -40 + Math.sin(a) * 80; glow(ctx, x, y, 9, 'rgba(255,240,180,0.9)', 'rgba(0,0,0,0)'); ctx.fillStyle = '#fff6c8'; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill(); }
ctx.restore();
finish(ctx, canvas, 'celestial-galaxy.jpg', '#f0d8ff', '#9b6cd8', '#c08cff');
}
