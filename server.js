const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT) || 3460;
const HOST = '0.0.0.0';
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg'
};

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DEFAULT_USERS = [];

function pairKey(a, b) {
  return [a, b].sort().join('__');
}

function createInitialStore() {
  return {
    users: [],
    directMessages: {},
    circleMessages: {},
    campusState: {}
  };
}

function loadStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      const users = (Array.isArray(parsed.users) ? parsed.users : []).map((u) => ({
        ...u,
        email: (u.email || `${u.id}@campus.edu`).toLowerCase()
      }));
      return {
        users,
        directMessages: parsed.directMessages && typeof parsed.directMessages === 'object' ? parsed.directMessages : {},
        circleMessages: parsed.circleMessages && typeof parsed.circleMessages === 'object' ? parsed.circleMessages : {},
        campusState: parsed.campusState && typeof parsed.campusState === 'object' ? parsed.campusState : {}
      };
    }
  } catch {
    // Fall back to defaults
  }
  const initial = createInitialStore();
  fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
  return initial;
}

let store = loadStore();

function saveStore() {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
}

// Active SSE clients: Map<res, { userId: string }>
const sseClients = new Map();

function getOnlineUserIds() {
  const ids = new Set();
  for (const meta of sseClients.values()) {
    if (meta.userId) ids.add(meta.userId);
  }
  return Array.from(ids);
}

function broadcastAll(eventName, payload) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [res] of sseClients.entries()) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

function broadcastToUsers(targetIds, eventName, payload) {
  const set = new Set(targetIds);
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [res, meta] of sseClients.entries()) {
    if (set.has(meta.userId)) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  // Real-time SSE stream
  if (reqUrl.pathname === '/api/stream' && req.method === 'GET') {
    const userId = reqUrl.searchParams.get('userId') || 'elizabeth';
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });
    sseClients.set(res, { userId });
    res.write(`event: presence\ndata: ${JSON.stringify({ onlineUserIds: getOnlineUserIds() })}\n\n`);
    broadcastAll('presence', { onlineUserIds: getOnlineUserIds() });

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
      broadcastAll('presence', { onlineUserIds: getOnlineUserIds() });
    });
    return;
  }

  // Bootstrap state for client
  if (reqUrl.pathname === '/api/bootstrap' && req.method === 'GET') {
    sendJson(res, 200, {
      users: store.users,
      directMessages: store.directMessages,
      circleMessages: store.circleMessages,
      onlineUserIds: getOnlineUserIds(),
      campusState: store.campusState
    });
    return;
  }

  // Email ID-only login (find existing user by email or create one)
  if (reqUrl.pathname === '/api/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendJson(res, 400, { error: 'Please enter a valid email ID' });
      }

      const existing = store.users.find((u) => String(u.email || '').toLowerCase() === email);
      if (existing) {
        return sendJson(res, 200, { ok: true, user: existing, users: store.users, created: false });
      }

      const localPart = email.split('@')[0];
      const nameParts = localPart
        .replace(/[._-]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const displayName = nameParts.length
        ? nameParts.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
        : 'Campus Student';
      const avatar = (nameParts.length >= 2
        ? nameParts[0][0] + nameParts[1][0]
        : localPart.slice(0, 2)
      ).toUpperCase();
      const slug = localPart.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'student';
      const id = `${slug}-${Date.now().toString(36).slice(-4)}`;
      const colors = ['#F2E852', '#4ADE80', '#F97316', '#EC4899', '#38BDF8', '#14B8A6'];

      const newUser = {
        id,
        name: displayName,
        email,
        age: 20,
        handle: '@' + localPart.toLowerCase().replace(/[^a-z0-9._]/g, ''),
        avatar: avatar || 'CS',
        faculty: 'Campus Student · Verified Email',
        vibe: 'Campus Member',
        about: `Signed in via ${email}. Ready to connect, study & order on NEXA Campus.`,
        interests: ['Campus Life', 'Coffee', 'StudyBuddy'],
        mutuals: 1,
        color: colors[store.users.length % colors.length]
      };
      store.users.push(newUser);
      saveStore();
      broadcastAll('users_updated', { users: store.users });
      return sendJson(res, 201, { ok: true, user: newUser, users: store.users, created: true });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // Create or update student profile
  if (reqUrl.pathname === '/api/users' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      if (!name) return sendJson(res, 400, { error: 'Name is required' });

      if (body.id) {
        const existing = store.users.find((u) => u.id === body.id);
        if (existing) {
          existing.name = name;
          existing.avatar = name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
          if (body.faculty) existing.faculty = String(body.faculty).trim();
          if (body.about !== undefined) existing.about = String(body.about).trim();
          if (Array.isArray(body.interests)) existing.interests = body.interests;
          saveStore();
          broadcastAll('users_updated', { users: store.users });
          return sendJson(res, 200, { user: existing, users: store.users });
        }
      }

      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'student';
      const id = `${slug}-${Date.now().toString(36).slice(-4)}`;
      const colors = ['#F2E852', '#4ADE80', '#F97316', '#EC4899', '#38BDF8', '#14B8A6'];
      const newUser = {
        id,
        name,
        age: Number(body.age) || 20,
        handle: '@' + slug.replace(/-/g, '.'),
        avatar: name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase(),
        faculty: String(body.faculty || 'Campus Student, 1st Year').trim(),
        vibe: 'New Member',
        about: String(body.about || 'Joined NEXA Campus for 1-on-1 chats, circles & study sprints.').trim(),
        interests: Array.isArray(body.interests) && body.interests.length ? body.interests : ['Campus Life', 'Coffee', 'Study'],
        mutuals: 1,
        color: colors[store.users.length % colors.length]
      };
      store.users.push(newUser);
      saveStore();
      broadcastAll('users_updated', { users: store.users });
      return sendJson(res, 201, { user: newUser, users: store.users });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // Send 1-on-1 DM
  if (reqUrl.pathname === '/api/dm' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const { fromId, toId, text, replyTo, card } = body;
      if (!fromId || !toId || (!String(text || '').trim() && !card)) {
        return sendJson(res, 400, { error: 'fromId, toId, and text are required' });
      }
      const key = pairKey(fromId, toId);
      if (!store.directMessages[key]) store.directMessages[key] = [];
      const msg = {
        id: 'dm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        fromId,
        toId,
        text: String(text || '').trim(),
        replyTo: replyTo || null,
        card: card || null,
        timestamp: Date.now(),
        read: false
      };
      store.directMessages[key].push(msg);
      saveStore();
      broadcastToUsers([fromId, toId], 'dm', { pairKey: key, message: msg });
      return sendJson(res, 201, { ok: true, message: msg });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // Mark 1-on-1 messages read
  if (reqUrl.pathname === '/api/dm/read' && req.method === 'POST') {
    try {
      const { userId, peerId } = await readJsonBody(req);
      if (!userId || !peerId) return sendJson(res, 400, { error: 'Missing userId or peerId' });
      const key = pairKey(userId, peerId);
      const list = store.directMessages[key] || [];
      let changed = false;
      for (const m of list) {
        if (m.toId === userId && m.fromId === peerId && !m.read) {
          m.read = true;
          changed = true;
        }
      }
      if (changed) {
        saveStore();
        broadcastToUsers([userId, peerId], 'dm_read', { pairKey: key, readerId: userId, peerId });
      }
      return sendJson(res, 200, { ok: true, changed });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // Typing indicator for 1-on-1 chat
  if (reqUrl.pathname === '/api/typing' && req.method === 'POST') {
    try {
      const { fromId, toId, isTyping } = await readJsonBody(req);
      if (fromId && toId) {
        broadcastToUsers([toId], 'typing', { fromId, toId, isTyping: Boolean(isTyping) });
      }
      return sendJson(res, 200, { ok: true });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // Circle group chat message
  if (reqUrl.pathname === '/api/circle-msg' && req.method === 'POST') {
    try {
      const { circleId, senderId, senderName, text } = await readJsonBody(req);
      if (!circleId || !String(text || '').trim()) {
        return sendJson(res, 400, { error: 'circleId and text required' });
      }
      if (!store.circleMessages[circleId]) store.circleMessages[circleId] = [];
      const msg = {
        id: 'cm-' + Date.now(),
        senderId,
        senderName,
        text: String(text).trim(),
        timestamp: Date.now()
      };
      store.circleMessages[circleId].push(msg);
      saveStore();
      broadcastAll('circle_msg', { circleId, message: msg });
      return sendJson(res, 201, { ok: true, message: msg });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // Legacy/aux campus state sync
  if (reqUrl.pathname === '/api/state' && req.method === 'GET') {
    return sendJson(res, 200, store.campusState || {});
  }

  if (reqUrl.pathname === '/api/state' && req.method === 'POST') {
    try {
      const parsed = await readJsonBody(req);
      store.campusState = parsed;
      saveStore();
      return sendJson(res, 200, { ok: true });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message });
    }
  }

  // Static files
  const cleanPath = reqUrl.pathname === '/' ? '/index.html' : reqUrl.pathname;
  const safePath = path.normalize(cleanPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(ROOT, safePath);

  if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`NEXA Campus server running locally: http://127.0.0.1:${PORT}`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`Share on same Wi-Fi / Hotspot (${name}): http://${net.address}:${PORT}`);
      }
    }
  }
});
