import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { config } from './lib/config.js';
import { getDb } from './lib/db.js';
import { isBotOwner } from './lib/owners.js';
import { renderShopPreview } from './views-commands.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Health check
app.get('/healthz', (req, res) => res.status(200).json({ ok: true, uptime: process.uptime() }));

// Auth middleware for dashboard routes
function requireOwner(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token || !isBotOwner(token)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// Landing page
app.get('/', (req, res) => {
  res.type('html').send(renderLandingPage());
});

// Dashboard
app.get('/dashboard', requireOwner, (req, res) => {
  res.type('html').send(renderDashboard());
});

// Shop preview
app.get('/shop-preview', (req, res) => {
  res.type('html').send(renderShopPreview());
});

// API: server stats
app.get('/api/stats', requireOwner, (req, res) => {
  try {
    const db = getDb();
    const guildCount = db.prepare('SELECT COUNT(*) AS c FROM guilds').get()?.c || 0;
    const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get()?.c || 0;
    res.json({ guilds: guildCount, users: userCount, uptime: process.uptime() });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: recent messages
app.get('/api/messages', requireOwner, (req, res) => {
  try {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 50').all();
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API: guilds
app.get('/api/guilds', requireOwner, (req, res) => {
  try {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM guilds').all();
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Socket.io for live updates
io.on('connection', (socket) => {
  socket.on('subscribe', (guildId) => {
    socket.join(`guild:${guildId}`);
  });
});

function renderLandingPage() {
  // Delegate to views.js
  const { renderLanding } = require('./views.js');
  return renderLanding();
}

function renderDashboard() {
  const { renderDashboardView } = require('./views.js');
  return renderDashboardView();
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  log?.info?.(`Dashboard listening on port ${PORT}`);
});

export { app, server, io };
