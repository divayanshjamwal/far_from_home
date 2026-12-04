(function () {
  'use strict';

  const DATA = window.NEXA_DATA;
  const STORAGE_KEY = 'nexa_campus_state_v2';
  const TAB_USER_KEY = 'nexa_tab_user_id';
  const REMEMBER_USER_KEY = 'nexa_remembered_user_id';

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // Ignore storage errors
    }
    return null;
  }

  const saved = loadLocal();

  const GUEST_PROFILE = {
    id: null,
    name: 'Guest Student',
    email: '',
    handle: '@guest',
    avatar: '?',
    faculty: 'Sign in with your Email ID',
    about: 'Enter your Email ID to unlock live 1-on-1 chat, circles, study rooms & canteen orders.',
    interests: ['Campus Life'],
    color: '#F2E852'
  };

  const state = {
    view: (saved && saved.view) || 'home',
    currentUserId: sessionStorage.getItem(TAB_USER_KEY) || localStorage.getItem(REMEMBER_USER_KEY) || null,
    users: [],
    onlineUserIds: [],
    directMessages: {},
    circleMessages: {},
    typingFrom: {}, // { peerId: timestamp }
    activeDmPeerId: sessionStorage.getItem('nexa_active_dm_peer') || '',
    dmSearch: '',
    dmFilter: 'all',
    replyingTo: null,
    joinedCircles: (saved && saved.joinedCircles) || ['circle-design', 'circle-foodies'],
    customCircles: (saved && saved.customCircles) || [],
    followedStudents: (saved && saved.followedStudents) || [],
    skippedStudents: (saved && saved.skippedStudents) || [],
    joinedRooms: (saved && saved.joinedRooms) || ['room-dsa'],
    customRooms: (saved && saved.customRooms) || [],
    customPins: (saved && saved.customPins) || [],
    selectedPinId: (saved && saved.selectedPinId) || 'pin-library',
    mapMode: 'map',
    circleCategory: 'All',
    circleSearch: '',
    befriendSearch: '',
    vendorFilter: 'all',
    foodCategory: 'All',
    fulfillment: (saved && saved.fulfillment) || 'pickup',
    paymentMethod: (saved && saved.paymentMethod) || 'upi',
    orderDate: (saved && saved.orderDate) || 'Today',
    orderSlot: (saved && saved.orderSlot) || 'Within 20 mins',
    cart: (saved && saved.cart) || { shawarma: 1, matcha: 1 },
    orders: (saved && saved.orders) || [
      {
        id: 'NX-734107',
        date: 'Today · 10:45 AM',
        items: [{ name: 'Cantify Samosa & Masala Chai', qty: 2, price: 60 }],
        total: 120,
        fulfillment: 'Pickup · Main Canteen',
        paymentMethod: 'UPI QR (divayanshjamwal20071@okicici)',
        status: 'Ready at Counter'
      }
    ],
    activeDrawerThreadId: 'circle-design',
    heroSearch: '',
    pomodoro: {
      durationSec: 25 * 60,
      remainingSec: 25 * 60,
      running: false,
      label: '25m Pomodoro'
    }
  };

  let timerHandle = null;
  let sseSource = null;
  let typingCooldown = 0;

  function pairKey(a, b) {
    return [a, b].sort().join('__');
  }

  function getCurrentUser() {
    if (!state.currentUserId) return GUEST_PROFILE;
    return state.users.find((u) => u.id === state.currentUserId) || GUEST_PROFILE;
  }

  function isLoggedIn() {
    return Boolean(state.currentUserId && state.users.some((u) => u.id === state.currentUserId));
  }

  function getPeers() {
    return state.users.filter((u) => u.id !== state.currentUserId);
  }

  function getUser(id) {
    return state.users.find((u) => u.id === id);
  }

  function persistLocal() {
    try {
      if (state.currentUserId) sessionStorage.setItem(TAB_USER_KEY, state.currentUserId);
      else sessionStorage.removeItem(TAB_USER_KEY);
      sessionStorage.setItem('nexa_active_dm_peer', state.activeDmPeerId);
      const copy = {
        view: state.view,
        joinedCircles: state.joinedCircles,
        customCircles: state.customCircles,
        followedStudents: state.followedStudents,
        skippedStudents: state.skippedStudents,
        joinedRooms: state.joinedRooms,
        customRooms: state.customRooms,
        customPins: state.customPins,
        selectedPinId: state.selectedPinId,
        fulfillment: state.fulfillment,
        paymentMethod: state.paymentMethod,
        orderDate: state.orderDate,
        orderSlot: state.orderSlot,
        cart: state.cart,
        orders: state.orders
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
    } catch {
      // Ignore storage errors
    }
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatTime(ts) {
    if (!ts) return '';
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function toast(text) {
    const stack = document.getElementById('toast-stack');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function getAllCircles() {
    return [...state.customCircles, ...DATA.circles];
  }

  function getAllRooms() {
    return [...state.customRooms, ...DATA.studyRooms];
  }

  function getAllPins() {
    return [...DATA.mapPins, ...state.customPins];
  }

  function getCartCount() {
    return Object.values(state.cart).reduce((sum, q) => sum + (Number(q) || 0), 0);
  }

  function getDmThread(peerId) {
    return state.directMessages[pairKey(state.currentUserId, peerId)] || [];
  }

  function getUnreadFromPeer(peerId) {
    return getDmThread(peerId).filter((m) => m.toId === state.currentUserId && m.fromId === peerId && !m.read).length;
  }

  function getTotalDmUnread() {
    return getPeers().reduce((sum, p) => sum + getUnreadFromPeer(p.id), 0);
  }

  async function markPeerRead(peerId) {
    const unread = getUnreadFromPeer(peerId);
    if (!unread) return;
    const key = pairKey(state.currentUserId, peerId);
    (state.directMessages[key] || []).forEach((m) => {
      if (m.toId === state.currentUserId && m.fromId === peerId) m.read = true;
    });
    updateChrome();
    if (location.protocol.startsWith('http')) {
      fetch('/api/dm/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: state.currentUserId, peerId })
      }).catch(() => {});
    }
  }

  async function bootstrapServer() {
    if (!location.protocol.startsWith('http')) return;
    try {
      const res = await fetch('/api/bootstrap');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.users)) state.users = data.users;
      if (data.directMessages) state.directMessages = data.directMessages;
      if (data.circleMessages) state.circleMessages = data.circleMessages;
      if (Array.isArray(data.onlineUserIds)) state.onlineUserIds = data.onlineUserIds;
      if (state.currentUserId && !getUser(state.currentUserId)) {
        state.currentUserId = null;
        sessionStorage.removeItem(TAB_USER_KEY);
        localStorage.removeItem(REMEMBER_USER_KEY);
      }
      if (state.activeDmPeerId === state.currentUserId) {
        const firstPeer = getPeers()[0];
        if (firstPeer) state.activeDmPeerId = firstPeer.id;
      }
      syncAuthScreen();
      updateChrome();
      render();
      if (!document.getElementById('chat-drawer').classList.contains('hidden')) {
        renderChatDrawer();
      }
    } catch {
      // Static fallback
    }
  }

  function connectSse() {
    if (!isLoggedIn() || !location.protocol.startsWith('http') || typeof EventSource === 'undefined') return;
    if (sseSource) sseSource.close();

    sseSource = new EventSource(`/api/stream?userId=${encodeURIComponent(state.currentUserId)}`);

    sseSource.addEventListener('presence', (e) => {
      const payload = JSON.parse(e.data);
      state.onlineUserIds = payload.onlineUserIds || [];
      if (state.view === 'chat') renderChatPreservingInput();
    });

    sseSource.addEventListener('users_updated', (e) => {
      const payload = JSON.parse(e.data);
      if (Array.isArray(payload.users)) {
        state.users = payload.users;
        updateChrome();
        render();
      }
    });

    sseSource.addEventListener('dm', (e) => {
      const payload = JSON.parse(e.data);
      const { pairKey: key, message } = payload;
      if (!state.directMessages[key]) state.directMessages[key] = [];
      if (!state.directMessages[key].some((m) => m.id === message.id)) {
        state.directMessages[key].push(message);
      }

      if (message.fromId !== state.currentUserId) {
        delete state.typingFrom[message.fromId];
        if (state.view === 'chat' && state.activeDmPeerId === message.fromId) {
          markPeerRead(message.fromId);
        } else {
          const sender = getUser(message.fromId);
          toast(`💬 ${sender ? sender.name : 'Student'}: ${message.text.slice(0, 46)}`);
        }
      }

      updateChrome();
      if (state.view === 'chat') renderChatPreservingInput(true);
      if (!document.getElementById('chat-drawer').classList.contains('hidden')) renderChatDrawer();
    });

    sseSource.addEventListener('dm_read', (e) => {
      const payload = JSON.parse(e.data);
      const list = state.directMessages[payload.pairKey] || [];
      list.forEach((m) => {
        if (m.toId === payload.readerId) m.read = true;
      });
      updateChrome();
      if (state.view === 'chat') renderChatPreservingInput();
    });

    sseSource.addEventListener('typing', (e) => {
      const payload = JSON.parse(e.data);
      if (payload.toId !== state.currentUserId) return;
      if (payload.isTyping) {
        state.typingFrom[payload.fromId] = Date.now();
        setTimeout(() => {
          if (state.typingFrom[payload.fromId] && Date.now() - state.typingFrom[payload.fromId] >= 2400) {
            delete state.typingFrom[payload.fromId];
            if (state.view === 'chat') renderChatPreservingInput();
          }
        }, 2500);
      } else {
        delete state.typingFrom[payload.fromId];
      }
      if (state.view === 'chat' && state.activeDmPeerId === payload.fromId) {
        const ind = document.getElementById('dm-typing-indicator');
        if (ind) {
          const peer = getUser(payload.fromId);
          ind.textContent = payload.isTyping ? `${peer ? peer.name.split(' ')[0] : 'Friend'} is typing...` : '';
        }
      }
    });

    sseSource.addEventListener('circle_msg', (e) => {
      const payload = JSON.parse(e.data);
      if (!state.circleMessages[payload.circleId]) state.circleMessages[payload.circleId] = [];
      if (!state.circleMessages[payload.circleId].some((m) => m.id === payload.message.id)) {
        state.circleMessages[payload.circleId].push(payload.message);
      }
      if (!document.getElementById('chat-drawer').classList.contains('hidden')) renderChatDrawer();
    });
  }

  function updateChrome() {
    const logged = isLoggedIn();
    const me = getCurrentUser();
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === state.view);
    });
    const dmUnread = logged ? getTotalDmUnread() : 0;
    const dmBadge = document.getElementById('nav-dm-unread');
    if (dmBadge) {
      dmBadge.textContent = dmUnread;
      dmBadge.classList.toggle('hidden', dmUnread === 0);
    }
    const drawerBadge = document.getElementById('nav-unread-count');
    if (drawerBadge) drawerBadge.textContent = dmUnread;

    document.getElementById('nav-circles-count').textContent = state.joinedCircles.length;
    const remaining = getPeers().filter(
      (s) => !state.followedStudents.includes(s.id) && !state.skippedStudents.includes(s.id)
    ).length;
    document.getElementById('nav-befriend-count').textContent = remaining;
    document.getElementById('nav-cart-count').textContent = getCartCount();
    document.getElementById('topbar-user-avatar').textContent = logged ? me.avatar : '→';
    document.getElementById('topbar-user-name').textContent = logged ? me.name.split(' ')[0] : 'Login';
  }

  function setView(viewName, dmPeerId) {
    state.view = viewName;
    if (dmPeerId) state.activeDmPeerId = dmPeerId;
    persistLocal();
    updateChrome();
    render();
    if (viewName === 'chat' && state.activeDmPeerId) {
      markPeerRead(state.activeDmPeerId);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function sendDirectMessage(toId, text, card) {
    const clean = String(text || '').trim();
    if (!clean && !card) return;
    const payload = {
      fromId: state.currentUserId,
      toId,
      text: clean,
      replyTo: state.replyingTo ? { id: state.replyingTo.id, senderName: state.replyingTo.senderName, text: state.replyingTo.text } : null,
      card: card || null
    };
    state.replyingTo = null;

    if (location.protocol.startsWith('http')) {
      try {
        const res = await fetch('/api/dm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          const data = await res.json();
          const key = pairKey(state.currentUserId, toId);
          if (!state.directMessages[key]) state.directMessages[key] = [];
          if (!state.directMessages[key].some((m) => m.id === data.message.id)) {
            state.directMessages[key].push(data.message);
          }
          renderChatPreservingInput(true);
          return;
        }
      } catch {
        // Fallback local
      }
    }

    const key = pairKey(state.currentUserId, toId);
    if (!state.directMessages[key]) state.directMessages[key] = [];
    state.directMessages[key].push({
      id: 'dm-' + Date.now(),
      ...payload,
      timestamp: Date.now(),
      read: false
    });
    renderChatPreservingInput(true);
  }

  function renderChat() {
    const me = getCurrentUser();
    const peers = getPeers();
    if (!peers.some((p) => p.id === state.activeDmPeerId) && peers.length) {
      state.activeDmPeerId = peers[0].id;
    }
    const activePeer = getUser(state.activeDmPeerId) || peers[0];
    const q = state.dmSearch.trim().toLowerCase();

    const filteredPeers = peers
      .filter((p) => {
        const matchText = !q || p.name.toLowerCase().includes(q) || p.faculty.toLowerCase().includes(q);
        const isOnline = state.onlineUserIds.includes(p.id);
        const unread = getUnreadFromPeer(p.id);
        if (state.dmFilter === 'online' && !isOnline) return false;
        if (state.dmFilter === 'unread' && unread === 0) return false;
        return matchText;
      })
      .sort((a, b) => {
        const aLast = getDmThread(a.id).slice(-1)[0]?.timestamp || 0;
        const bLast = getDmThread(b.id).slice(-1)[0]?.timestamp || 0;
        return bLast - aLast;
      });

    const thread = activePeer ? getDmThread(activePeer.id) : [];
    const peerOnline = activePeer && state.onlineUserIds.includes(activePeer.id);
    const peerTyping = activePeer && state.typingFrom[activePeer.id];

    return `
      <div class="section-header" style="margin-bottom:14px;">
        <div>
          <span class="eyebrow">NEXA · REAL-TIME 1-ON-1 CHAT</span>
          <h2 style="margin:4px 0 2px;">Direct Messages</h2>
          <p>Signed in as <strong style="color:var(--yellow);">${esc(me.name)}</strong> (${esc(me.email || me.handle)}) — open a 2nd tab and sign in with another Email ID to chat live 1-on-1.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-dark btn-sm" id="dm-switch-account-btn">⇄ Switch Email ID</button>
          <button class="btn btn-yellow btn-sm" id="dm-open-second-tab-btn">↗ Open 2nd Chat Tab</button>
        </div>
      </div>

      <section class="dm-shell">
        <aside class="dm-sidebar">
          <div class="dm-sidebar-head">
            <input class="search-inline" style="width:100%;min-width:0;" id="dm-search-input" value="${esc(state.dmSearch)}" placeholder="Search students..." />
            <div class="chip-tabs">
              <button class="chip-tab ${state.dmFilter === 'all' ? 'active' : ''}" data-dm-filter="all">All (${peers.length})</button>
              <button class="chip-tab ${state.dmFilter === 'online' ? 'active' : ''}" data-dm-filter="online">Online</button>
              <button class="chip-tab ${state.dmFilter === 'unread' ? 'active' : ''}" data-dm-filter="unread">Unread</button>
            </div>
          </div>

          <div class="dm-contact-list">
            ${
              filteredPeers.length
                ? filteredPeers
                    .map((p) => {
                      const msgs = getDmThread(p.id);
                      const last = msgs[msgs.length - 1];
                      const unread = getUnreadFromPeer(p.id);
                      const online = state.onlineUserIds.includes(p.id);
                      const preview = last
                        ? (last.fromId === state.currentUserId ? 'You: ' : '') + (last.text || (last.card ? last.card.title : ''))
                        : 'Say hi & start a 1-on-1 chat!';
                      return `
                      <button class="dm-contact-item ${activePeer && p.id === activePeer.id ? 'active' : ''}" data-dm-peer="${esc(p.id)}">
                        <div class="dm-avatar-wrap">
                          <div class="avatar-lg" style="width:44px;height:44px;border-radius:14px;font-size:0.95rem;background:${esc(p.color || '#F2E852')};">${esc(p.avatar)}</div>
                          <span class="dm-online-dot ${online ? '' : 'offline'}"></span>
                        </div>
                        <div class="dm-contact-meta">
                          <div class="dm-contact-top">
                            <strong>${esc(p.name)}</strong>
                            <small>${last ? formatTime(last.timestamp) : ''}</small>
                          </div>
                          <div class="dm-contact-preview">
                            <span>${esc(preview)}</span>
                            ${unread ? `<span class="dm-unread-badge">${unread}</span>` : ''}
                          </div>
                        </div>
                      </button>
                    `;
                    })
                    .join('')
                : '<p style="color:var(--ink-subtle);padding:16px;font-size:0.84rem;text-align:center;">No contacts match that filter.</p>'
            }
          </div>
        </aside>

        <div class="dm-thread">
          ${
            activePeer
              ? `
              <div class="dm-thread-header">
                <div style="display:flex;align-items:center;gap:12px;">
                  <div class="dm-avatar-wrap">
                    <div class="avatar-lg" style="width:44px;height:44px;border-radius:14px;font-size:0.95rem;background:${esc(activePeer.color || '#F2E852')};">${esc(activePeer.avatar)}</div>
                    <span class="dm-online-dot ${peerOnline ? '' : 'offline'}"></span>
                  </div>
                  <div>
                    <strong style="font-size:1.02rem;display:block;">${esc(activePeer.name)}</strong>
                    <div style="display:flex;align-items:center;gap:8px;">
                      <small style="color:${peerOnline ? '#4ADE80' : 'var(--ink-subtle)'};font-weight:700;">
                        ${peerOnline ? '● Online now' : '○ Active on campus'}
                      </small>
                      <small style="color:var(--ink-subtle);">· ${esc(activePeer.faculty)}</small>
                      <span id="dm-typing-indicator" class="dm-typing-pill">${peerTyping ? `${esc(activePeer.name.split(' ')[0])} is typing...` : ''}</span>
                    </div>
                  </div>
                </div>
                <div style="display:flex;gap:8px;">
                  <button class="btn btn-dark btn-sm" data-inspect-student="${esc(activePeer.id)}">View Profile</button>
                </div>
              </div>

              <div class="dm-messages-area" id="dm-messages-area">
                <div class="dm-date-divider">End-to-End Campus Thread · Today</div>
                ${
                  thread.length
                    ? thread
                        .map((m) => {
                          const isMe = m.fromId === state.currentUserId;
                          return `
                          <div class="dm-bubble-row ${isMe ? 'me' : ''}">
                            <div class="dm-bubble">
                              ${
                                m.replyTo
                                  ? `<div class="dm-reply-quote"><strong>${esc(m.replyTo.senderName)}</strong>: ${esc(m.replyTo.text)}</div>`
                                  : ''
                              }
                              ${m.text ? `<div>${esc(m.text)}</div>` : ''}
                              ${
                                m.card
                                  ? `<div class="dm-card-invite">
                                      <div>
                                        <strong style="display:block;font-size:0.84rem;">${esc(m.card.title)}</strong>
                                        <small style="color:var(--ink-muted);">${esc(m.card.subtitle)}</small>
                                      </div>
                                      <button class="btn btn-yellow btn-sm" data-view="${esc(m.card.targetView)}">${esc(m.card.cta)}</button>
                                    </div>`
                                  : ''
                              }
                            </div>
                            <div class="dm-bubble-footer">
                              <span>${formatTime(m.timestamp)}</span>
                              ${isMe ? `<span style="color:${m.read ? 'var(--yellow)' : 'var(--ink-subtle)'};font-weight:700;">${m.read ? '✓✓ Seen' : '✓ Sent'}</span>` : ''}
                              <button class="dm-reply-trigger" data-reply-msg="${esc(m.id)}">Reply</button>
                            </div>
                          </div>
                        `;
                        })
                        .join('')
                    : `<div style="text-align:center;margin:auto;max-width:340px;">
                        <div style="font-size:2.2rem;margin-bottom:8px;">⚡</div>
                        <h3 style="margin:0 0 6px;">Start a 1-on-1 chat with ${esc(activePeer.name.split(' ')[0])}</h3>
                        <p style="color:var(--ink-muted);font-size:0.86rem;">Send a quick hello, invite them to a StudyBuddy sprint, or split a Cantify meal.</p>
                      </div>`
                }
              </div>

              <div class="dm-composer-wrap">
                ${
                  state.replyingTo
                    ? `<div class="dm-reply-banner">
                        <span>Replying to <strong>${esc(state.replyingTo.senderName)}</strong>: ${esc(state.replyingTo.text.slice(0, 60))}</span>
                        <button id="dm-cancel-reply" aria-label="Cancel reply">✕</button>
                      </div>`
                    : ''
                }
                <div class="dm-quick-chips">
                  <button class="tag-pill" data-dm-quick="👋 Hey! Free on campus right now?">👋 Hey!</button>
                  <button class="tag-pill" data-dm-quick="☕ Coffee at Union Rooftop?">☕ Coffee?</button>
                  <button class="tag-pill" data-dm-invite="study">📚 Invite to Study Room</button>
                  <button class="tag-pill" data-dm-invite="food">🌯 Split Shawarma Order</button>
                </div>
                <form class="drawer-input-row" id="dm-send-form">
                  <input type="text" id="dm-message-input" placeholder="Message ${esc(activePeer.name)}..." autocomplete="off" />
                  <button type="submit" class="btn btn-yellow">Send →</button>
                </form>
              </div>
            `
              : '<div style="margin:auto;text-align:center;max-width:340px;padding:24px;color:var(--ink-muted);">No other signed-in students yet. Click <strong>Open 2nd Chat Tab</strong> and sign in with another Email ID to chat 1-on-1.</div>'
          }
        </div>
      </section>
    `;
  }

  function renderChatPreservingInput(scrollBottom = false) {
    const inputEl = document.getElementById('dm-message-input');
    const draft = inputEl ? inputEl.value : '';
    const hadFocus = inputEl && document.activeElement === inputEl;
    render();
    const newInput = document.getElementById('dm-message-input');
    if (newInput) {
      newInput.value = draft;
      if (hadFocus) newInput.focus();
    }
    if (scrollBottom) {
      const area = document.getElementById('dm-messages-area');
      if (area) area.scrollTop = area.scrollHeight;
    }
  }

  function renderCampusSvgMap(pins, interactive) {
    return `
      <svg viewBox="0 0 600 420" width="100%" height="100%" style="display:block;min-height:${interactive ? '520px' : '230px'};background:#203823;" aria-label="Illustrated Campus Map">
        <defs>
          <pattern id="gridGrass" width="40" height="40" patternUnits="userSpaceOnUse">
            <rect width="40" height="40" fill="#234027"/>
            <circle cx="10" cy="12" r="1.5" fill="#2E5433"/>
            <circle cx="30" cy="28" r="1.5" fill="#2E5433"/>
          </pattern>
        </defs>
        <rect width="600" height="420" fill="url(#gridGrass)"/>
        <rect x="34" y="34" width="532" height="352" rx="28" fill="#2B4D2F" stroke="#3C6B42" stroke-width="2"/>
        <path d="M 34 210 L 566 210 M 300 34 L 300 386 M 120 90 L 480 330 M 145 34 L 145 386 M 455 34 L 455 386" stroke="#C7CEBF" stroke-width="14" stroke-linecap="round" opacity="0.88"/>
        <path d="M 34 210 L 566 210 M 300 34 L 300 386" stroke="#ECEFE7" stroke-width="4" stroke-dasharray="10 10" opacity="0.55"/>
        <g transform="translate(245, 148)">
          <rect width="110" height="72" rx="10" fill="#E2E8F0" stroke="#94A3B8" stroke-width="3"/>
          <rect x="14" y="12" width="82" height="48" rx="6" fill="#CBD5E1"/>
          <text x="55" y="40" text-anchor="middle" fill="#1E293B" font-size="10" font-weight="800">LIBRARY</text>
        </g>
        <g transform="translate(260, 278)">
          <rect width="145" height="68" rx="12" fill="#D4DBE4" stroke="#94A3B8" stroke-width="3"/>
          <text x="72" y="39" text-anchor="middle" fill="#1E293B" font-size="10" font-weight="800">STUDENT UNION</text>
        </g>
        <g transform="translate(82, 214)">
          <rect width="110" height="62" rx="12" fill="#FEF3C7" stroke="#F59E0B" stroke-width="3"/>
          <text x="55" y="36" text-anchor="middle" fill="#78350F" font-size="10" font-weight="800">CANTEEN</text>
        </g>
        <circle cx="485" cy="120" r="24" fill="#38BDF8" fill-opacity="0.65" stroke="#BAE6FD" stroke-width="4"/>
        <circle cx="95" cy="95" r="18" fill="#15803D"/>
        <circle cx="118" cy="82" r="14" fill="#166534"/>
        <circle cx="515" cy="290" r="20" fill="#15803D"/>
        <circle cx="490" cy="312" r="14" fill="#16A34A"/>
        <circle cx="205" cy="108" r="16" fill="#16A34A"/>
        <circle cx="385" cy="95" r="17" fill="#15803D"/>
        ${
          !interactive
            ? pins
                .slice(0, 4)
                .map(
                  (p) => `
            <g transform="translate(${(p.x / 100) * 600}, ${(p.y / 100) * 420})">
              <circle r="17" fill="#111317" stroke="#F2E852" stroke-width="3"/>
              <text y="4" text-anchor="middle" fill="#F2E852" font-size="11" font-weight="800">${esc(p.badge)}</text>
            </g>`
                )
                .join('')
            : ''
        }
      </svg>
    `;
  }

  function renderHome() {
    const me = getCurrentUser();
    const allCircles = getAllCircles();
    const allRooms = getAllRooms();
    const allPins = getAllPins();
    const q = state.heroSearch.trim().toLowerCase();

    let searchMatchesHtml = '';
    if (q) {
      const circleHits = allCircles.filter((c) => c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q));
      const roomHits = allRooms.filter((r) => r.title.toLowerCase().includes(q) || r.subject.toLowerCase().includes(q));
      const foodHits = DATA.foodItems.filter((f) => f.name.toLowerCase().includes(q) || f.vendorLabel.toLowerCase().includes(q));
      const peopleHits = getPeers().filter(
        (s) => s.name.toLowerCase().includes(q) || s.interests.some((i) => i.toLowerCase().includes(q))
      );

      searchMatchesHtml = `
        <div class="surface-card" style="margin-bottom:26px;border-color:rgba(242,232,82,0.4);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
            <div>
              <span class="eyebrow">INSTANT CAMPUS SEARCH</span>
              <h3 style="margin:4px 0 0;">Results for "${esc(state.heroSearch)}"</h3>
            </div>
            <button class="btn btn-dark btn-sm" id="clear-hero-search">Clear</button>
          </div>
          <div class="cards-3" style="margin-top:8px;">
            ${circleHits.slice(0, 2).map((c) => `
              <div class="surface-card" style="padding:14px;">
                <span class="eyebrow">CIRCLE</span>
                <strong>${c.emoji} ${esc(c.name)}</strong>
                <small style="color:var(--ink-muted);">${c.activeNow} active · ${esc(c.location)}</small>
                <button class="btn btn-yellow btn-sm" data-view="circles">Open Circle</button>
              </div>`).join('')}
            ${foodHits.slice(0, 2).map((f) => `
              <div class="surface-card" style="padding:14px;">
                <span class="eyebrow">CANTEEN</span>
                <strong>${f.emoji} ${esc(f.name)}</strong>
                <small style="color:var(--ink-muted);">${esc(f.vendorLabel)} · ${f.currency}${f.price}</small>
                <button class="btn btn-yellow btn-sm" data-quick-add="${f.id}">+ Quick Add</button>
              </div>`).join('')}
            ${roomHits.slice(0, 2).map((r) => `
              <div class="surface-card" style="padding:14px;">
                <span class="eyebrow">STUDYBUDDY</span>
                <strong>📚 ${esc(r.title)}</strong>
                <small style="color:var(--ink-muted);">${r.seatsUsed}/${r.seatsMax} seats · ${esc(r.mode)}</small>
                <button class="btn btn-yellow btn-sm" data-view="study">Join Room</button>
              </div>`).join('')}
            ${peopleHits.slice(0, 2).map((s) => `
              <div class="surface-card" style="padding:14px;">
                <span class="eyebrow">STUDENT</span>
                <strong>⚡ ${esc(s.name)}</strong>
                <small style="color:var(--ink-muted);">${esc(s.faculty)}</small>
                <button class="btn btn-yellow btn-sm" data-open-dm="${s.id}">1-on-1 Chat</button>
              </div>`).join('')}
          </div>
        </div>
      `;
    }

    return `
      <section class="hero-grid">
        <div class="hero-copy-card">
          <span class="eyebrow">✦ NEXA · 1-ON-1 CHAT · TRIBECONNECT · STUDYBUDDY · CANTIFY</span>
          <h1 class="hero-title">
            CONNECT. CHAT.
            <span class="accent">DIVE IN.</span>
          </h1>
          <p class="hero-sub">
            Real-time 1-on-1 student messaging, campus circles, exam study rooms, secret map spots, and skip-the-line canteen pre-orders — unified in one dark-mode super-app.
          </p>

          <form class="hero-search-bar" id="hero-search-form">
            <span aria-hidden="true">🔍</span>
            <input type="text" id="hero-search-input" value="${esc(state.heroSearch)}" placeholder="Search students, circles, study rooms, shawarma..." />
            <button type="submit" class="btn btn-yellow btn-sm">Explore</button>
          </form>

          <div class="hero-cta-row">
            <button class="btn btn-yellow" data-view="chat">Open 1-on-1 Chat 💬</button>
            <button class="btn btn-dark" data-view="befriend">Find Your Tribe →</button>
            <button class="btn btn-dark" data-view="food">Pre-Order Canteen 🍔</button>
          </div>

          <div class="tag-cloud">
            <button class="tag-pill" data-view="chat">💬 Live 1-on-1 Chat</button>
            <button class="tag-pill" data-quick-search="Design">🎨 Streetwear &amp; Design</button>
            <button class="tag-pill" data-quick-search="Shawarma">🌯 Garlic Shawarma</button>
            <button class="tag-pill" data-quick-search="DSA">📚 DSA Study Room</button>
            <button class="tag-pill" data-view="map">🗺️ Live Campus Map</button>
          </div>
        </div>

        <div class="nexa-showcase">
          <div class="phone-frame">
            <div>
              <div class="phone-notch"></div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <span class="eyebrow">LIVE MAP</span>
                <span style="font-size:0.74rem;color:var(--ink-muted);">${allPins.length} Hotspots</span>
              </div>
              <div class="mini-map-surface">
                ${renderCampusSvgMap(allPins, false)}
              </div>
            </div>
            <div style="margin-top:12px;">
              <strong style="display:block;font-size:0.95rem;">Real-Time Campus Pins</strong>
              <small style="color:var(--ink-muted);display:block;margin-bottom:10px;">See where your friends, study sprints &amp; food drops are happening right now.</small>
              <button class="btn btn-yellow btn-sm" style="width:100%;" data-view="map">Open Interactive Map →</button>
            </div>
          </div>

          <div class="mini-profile-card">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:0.76rem;color:var(--ink-subtle);">${esc(me.handle)}</span>
              <span class="interest-chip yellow">${state.followedStudents.length} Friends · ${state.joinedCircles.length} Circles</span>
            </div>
            <div style="display:flex;align-items:center;gap:12px;">
              <div class="avatar-lg" style="background:${esc(me.color || '#F2E852')};">${esc(me.avatar)}</div>
              <div>
                <strong style="font-size:1.05rem;display:block;">${esc(me.name)}</strong>
                <small style="color:var(--yellow);font-weight:700;">${esc(me.faculty)}</small>
              </div>
            </div>
            <p style="margin:0;font-size:0.82rem;color:var(--ink-muted);line-height:1.45;">
              "${esc(me.about)}"
            </p>
            <div>
              <span class="eyebrow" style="font-size:0.65rem;margin-bottom:6px;">INTERESTS</span>
              <div class="interest-chips">
                ${(me.interests || []).map((t, idx) => `<span class="interest-chip ${idx < 2 ? 'yellow' : ''}">${esc(t)}</span>`).join('')}
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:auto;padding-top:6px;">
              <button class="btn btn-yellow btn-sm" id="hero-edit-profile">Switch Account</button>
              <button class="btn btn-dark btn-sm" data-view="chat">1-on-1 Chat</button>
            </div>
          </div>
        </div>
      </section>

      ${searchMatchesHtml}

      <section class="stats-strip" aria-label="Campus metrics">
        <div class="stat-card"><div><strong>212+</strong><span>StudyBuddy Rooms Live</span></div><div class="stat-badge">📚</div></div>
        <div class="stat-card"><div><strong>152K+</strong><span>Active Campus Students</span></div><div class="stat-badge">⚡</div></div>
        <div class="stat-card"><div><strong>Real-Time</strong><span>1-on-1 Chat &amp; Read Receipts</span></div><div class="stat-badge">💬</div></div>
        <div class="stat-card"><div><strong>&lt; 20m</strong><span>Skip-the-Line Canteen</span></div><div class="stat-badge">🍔</div></div>
      </section>

      <section class="bento-grid">
        <article class="bento-card">
          <div>
            <span class="eyebrow">01 · REAL-TIME 1-ON-1 CHAT</span>
            <h3>Instant Student Direct Messages</h3>
            <p>Message classmates 1-on-1 with live typing indicators, reply quotes, online presence, and read receipts.</p>
          </div>
          <button class="btn btn-yellow btn-sm" data-view="chat">Open 1-on-1 Chat →</button>
        </article>
        <article class="bento-card">
          <div>
            <span class="eyebrow">02 · STUDYBUDDY</span>
            <h3>Prepare for Exams with Ease</h3>
            <p>Jump into live Pomodoro study rooms, grab free solved exam guides, and revise with classmates.</p>
          </div>
          <button class="btn btn-dark btn-sm" data-view="study">Enter Study Rooms →</button>
        </article>
        <article class="bento-card">
          <div>
            <span class="eyebrow">03 · FOODLANCER &amp; CANTIFY</span>
            <h3>Pre-Order From Cafeterias</h3>
            <p>Skip the lunch rush at UniConnect Grill, Cantify Express, TacoMaya, and Groov Bakery with slot pickup.</p>
          </div>
          <button class="btn btn-dark btn-sm" data-view="food">Order Canteen Food →</button>
        </article>
      </section>
    `;
  }

  function renderCircles() {
    const categories = ['All', 'Creative', 'Food & Hangout', 'Academics', 'Tech', 'Campus Life', 'Lifestyle'];
    const q = state.circleSearch.trim().toLowerCase();
    const list = getAllCircles().filter((c) => {
      const catOk = state.circleCategory === 'All' || c.category === state.circleCategory;
      const qOk = !q || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
      return catOk && qOk;
    });

    return `
      <div class="section-header">
        <div>
          <span class="eyebrow">TRIBECONNECT · SCOBEE · FIND YOUR CIRCLE</span>
          <h2>Student Circles &amp; Campus Communities</h2>
          <p>Discover verified campus groups that vibe with your major, hobbies, housing search, or weekend plans.</p>
        </div>
        <button class="btn btn-yellow" id="open-create-circle-btn">+ Create New Circle</button>
      </div>

      <div class="filter-row">
        <div class="chip-tabs">
          ${categories.map((cat) => `<button class="chip-tab ${state.circleCategory === cat ? 'active' : ''}" data-circle-cat="${esc(cat)}">${esc(cat)}</button>`).join('')}
        </div>
        <input class="search-inline" id="circle-search-input" value="${esc(state.circleSearch)}" placeholder="Filter circles by topic..." />
      </div>

      <div class="cards-3">
        ${list.map((c) => {
          const joined = state.joinedCircles.includes(c.id);
          return `
            <article class="surface-card">
              <div class="circle-top">
                <div class="circle-icon">${esc(c.emoji)}</div>
                <span class="interest-chip ${joined ? 'yellow' : ''}">${esc(c.category)}</span>
              </div>
              <div>
                <h3 style="margin:0 0 6px;font-family:var(--font-display);font-size:1.14rem;">${esc(c.name)}</h3>
                <p style="margin:0;font-size:0.88rem;color:var(--ink-muted);">${esc(c.description)}</p>
              </div>
              <div class="interest-chips">${c.tags.map((t) => `<span class="interest-chip">${esc(t)}</span>`).join('')}</div>
              <div class="circle-meta">
                <span>👥 ${c.members + (joined ? 1 : 0)} members</span>
                <span>🟢 ${c.activeNow} online</span>
              </div>
              <div style="font-size:0.78rem;color:var(--yellow);font-weight:600;">📍 ${esc(c.location)} · ${esc(c.nextMeetup)}</div>
              <div style="display:flex;gap:8px;margin-top:auto;">
                <button class="btn ${joined ? 'btn-dark' : 'btn-yellow'} btn-sm" style="flex:1;" data-toggle-circle="${esc(c.id)}">
                  ${joined ? '✓ Joined' : '+ Join Circle'}
                </button>
                <button class="btn btn-dark btn-sm" data-open-drawer-thread="${esc(c.id)}">💬 Chat</button>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderBefriend() {
    const peers = getPeers();
    const deck = peers.filter(
      (s) => !state.followedStudents.includes(s.id) && !state.skippedStudents.includes(s.id)
    );
    const spotlight = deck[0] || null;
    const q = state.befriendSearch.trim().toLowerCase();
    const gridList = peers.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.faculty.toLowerCase().includes(q) ||
        (s.interests || []).some((i) => i.toLowerCase().includes(q))
    );

    return `
      <div class="section-header">
        <div>
          <span class="eyebrow">BEFRIEND · NEXA PROFILES</span>
          <h2>Meet Students Who Share Your Vibe</h2>
          <p>Swipe through daily campus picks or start a 1-on-1 chat immediately.</p>
        </div>
        <div style="display:flex;gap:10px;align-items:center;">
          <span class="interest-chip yellow">⚡ ${state.followedStudents.length} Connected</span>
          ${state.skippedStudents.length ? `<button class="btn btn-dark btn-sm" id="reset-swipes-btn">Reset Skipped</button>` : ''}
        </div>
      </div>

      <div class="befriend-layout">
        <aside class="spotlight-deck-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <span class="eyebrow">BEFRIEND SPOTLIGHT</span>
            <span style="font-size:0.76rem;color:var(--ink-subtle);">${deck.length} left today</span>
          </div>
          ${
            spotlight
              ? `
              <div class="student-banner">
                <div class="avatar-lg" style="background:${esc(spotlight.color || '#F2E852')};">${esc(spotlight.avatar)}</div>
                <div>
                  <strong style="font-size:1.15rem;display:block;">${esc(spotlight.name)}, ${spotlight.age}</strong>
                  <small style="color:var(--ink-muted);display:block;">${esc(spotlight.faculty)}</small>
                  <small style="color:var(--yellow);font-weight:700;">${spotlight.mutuals || 3} mutual campus friends</small>
                </div>
              </div>
              <p style="font-size:0.88rem;color:var(--ink-muted);margin:0 0 14px;">${esc(spotlight.about)}</p>
              <span class="eyebrow" style="font-size:0.66rem;margin-bottom:8px;">CURRENT INTERESTS</span>
              <div class="interest-chips">
                ${(spotlight.interests || []).map((i, idx) => `<span class="interest-chip ${idx === 0 ? 'yellow' : ''}">${esc(i)}</span>`).join('')}
              </div>
              <div class="swipe-actions">
                <button class="btn btn-dark" data-skip-student="${esc(spotlight.id)}">✕ Pass</button>
                <button class="btn btn-yellow" data-follow-student="${esc(spotlight.id)}">⚡ Befriend</button>
              </div>
            `
              : `
              <div style="text-align:center;padding:24px 10px;">
                <div style="font-size:2rem;margin-bottom:8px;">✨</div>
                <h3 style="margin:0 0 6px;">${peers.length ? "You caught up on today's deck!" : 'No other students signed in yet'}</h3>
                <p style="color:var(--ink-muted);font-size:0.86rem;">${peers.length ? 'Message your matches in 1-on-1 Chat or reset skipped profiles.' : 'Sign in with a second Email ID in another tab to see real students here.'}</p>
                ${peers.length ? '<button class="btn btn-yellow btn-sm" id="reset-swipes-btn-2">Refresh Deck</button>' : ''}
              </div>
            `
          }
        </aside>

        <div>
          <div class="filter-row">
            <h3 style="margin:0;font-family:var(--font-display);">Campus Directory (${gridList.length})</h3>
            <input class="search-inline" id="befriend-search-input" value="${esc(state.befriendSearch)}" placeholder="Search major, name, or interest..." />
          </div>
          <div class="cards-2">
            ${gridList.map((s) => {
              const connected = state.followedStudents.includes(s.id);
              return `
                <article class="surface-card">
                  <div style="display:flex;align-items:center;gap:12px;">
                    <div class="avatar-lg" style="width:50px;height:50px;border-radius:15px;font-size:1.05rem;background:${esc(s.color || '#F2E852')};">${esc(s.avatar)}</div>
                    <div style="flex:1;">
                      <strong style="display:block;">${esc(s.name)}, ${s.age}</strong>
                      <small style="color:var(--ink-muted);">${esc(s.faculty)}</small>
                    </div>
                    <span class="interest-chip ${connected ? 'yellow' : ''}">${connected ? 'Connected' : esc(s.vibe || 'Student')}</span>
                  </div>
                  <p style="margin:0;font-size:0.85rem;color:var(--ink-muted);">${esc(s.about)}</p>
                  <div class="interest-chips">
                    ${(s.interests || []).slice(0, 4).map((i) => `<span class="interest-chip">${esc(i)}</span>`).join('')}
                  </div>
                  <div style="display:flex;gap:8px;margin-top:auto;">
                    <button class="btn btn-dark btn-sm" data-inspect-student="${esc(s.id)}">Profile</button>
                    <button class="btn ${connected ? 'btn-green' : 'btn-yellow'} btn-sm" style="flex:1;" data-follow-student="${esc(s.id)}">
                      ${connected ? '✓ Friends' : '+ Befriend'}
                    </button>
                    <button class="btn btn-dark btn-sm" data-open-dm="${esc(s.id)}" title="Open 1-on-1 Chat">💬 Chat</button>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function formatTimer(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  function renderStudy() {
    const rooms = getAllRooms();
    return `
      <div class="section-header">
        <div>
          <span class="eyebrow">STUDYBUDDY · VIRTUAL EXAM PREP</span>
          <h2>Prepare for Your Exams with Ease</h2>
          <p>Join live Pomodoro rooms, lock in with classmates, and grab free verified course guides.</p>
        </div>
        <button class="btn btn-yellow" id="open-create-room-btn">+ Host Study Room</button>
      </div>

      <section class="pomodoro-bar">
        <div>
          <span class="eyebrow">LIVE FOCUS TIMER · ${esc(state.pomodoro.label)}</span>
          <div class="timer-readout" id="pomodoro-display">${formatTimer(state.pomodoro.remainingSec)}</div>
          <small style="color:var(--ink-muted);">Stay synced with ${state.joinedRooms.length} joined study room(s)</small>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-yellow btn-sm" id="pomo-toggle-btn">${state.pomodoro.running ? '⏸ Pause' : '▶ Start Focus'}</button>
          <button class="btn btn-dark btn-sm" id="pomo-reset-btn">↺ Reset</button>
          <button class="btn btn-dark btn-sm" data-pomo-preset="25">25m Sprint</button>
          <button class="btn btn-dark btn-sm" data-pomo-preset="50">50m Deep Work</button>
        </div>
      </section>

      <div class="cards-2" style="margin-bottom:28px;">
        ${rooms.map((r) => {
          const joined = state.joinedRooms.includes(r.id);
          const seats = r.seatsUsed + (joined ? 1 : 0);
          return `
            <article class="surface-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <span class="interest-chip yellow">${esc(r.subject)}</span>
                <span style="font-size:0.78rem;color:#4ADE80;font-weight:700;">● ${seats}/${r.seatsMax} seats active</span>
              </div>
              <div>
                <h3 style="margin:0 0 4px;font-family:var(--font-display);">${esc(r.title)}</h3>
                <small style="color:var(--ink-muted);">Hosted by ${esc(r.host)} · ${esc(r.mode)}</small>
              </div>
              <div class="interest-chips">${r.tags.map((t) => `<span class="interest-chip">${esc(t)}</span>`).join('')}</div>
              <div style="display:flex;gap:10px;margin-top:auto;">
                <button class="btn ${joined ? 'btn-green' : 'btn-yellow'} btn-sm" style="flex:1;" data-toggle-room="${esc(r.id)}">
                  ${joined ? '✓ Inside Study Room' : 'Enter Study Room →'}
                </button>
              </div>
            </article>
          `;
        }).join('')}
      </div>

      <div class="section-header" style="margin-top:14px;">
        <div><span class="eyebrow">FREE STUDY MATERIAL</span><h2 style="font-size:1.5rem;">Verified Cheat Sheets &amp; Past Papers</h2></div>
      </div>
      <div class="cards-3">
        ${DATA.studyMaterials.map((m) => `
          <article class="surface-card">
            <span class="interest-chip yellow" style="align-self:flex-start;">${esc(m.tag)}</span>
            <div>
              <h3 style="margin:0 0 6px;font-size:1.05rem;">${esc(m.title)}</h3>
              <small style="color:var(--ink-muted);">${esc(m.course)} · ${esc(m.downloads)} downloads</small>
            </div>
            <button class="btn btn-dark btn-sm" data-download-guide="${esc(m.title)}">⬇ Preview &amp; Save Guide</button>
          </article>
        `).join('')}
      </div>
    `;
  }

  function renderFood() {
    const categories = ['All', 'Snacks & Burgers', 'Meals & Bowls', 'Bakery & Mart', 'Drinks'];
    const items = DATA.foodItems.filter((item) => {
      const vOk = state.vendorFilter === 'all' || item.vendor === state.vendorFilter;
      const cOk = state.foodCategory === 'All' || item.category === state.foodCategory;
      return vOk && cOk;
    });

    const cartEntries = Object.entries(state.cart)
      .filter(([, q]) => q > 0)
      .map(([id, qty]) => {
        const item = DATA.foodItems.find((f) => f.id === id);
        return item ? { ...item, qty } : null;
      })
      .filter(Boolean);

    const subtotal = cartEntries.reduce((s, i) => s + i.price * i.qty, 0);
    const packaging = cartEntries.length ? 10 : 0;
    const deliveryFee = cartEntries.length && state.fulfillment === 'delivery' ? 20 : 0;
    const discount = subtotal >= 250 ? 25 : 0;
    const total = Math.max(0, subtotal + packaging + deliveryFee - discount);

    return `
      <div class="section-header">
        <div>
          <span class="eyebrow">FOODLANCER · CANTIFY · GROOV · TACOMAYA · UNICONNECT</span>
          <h2>Pre-Order from Your Favourite Cafeterias</h2>
          <p>Skip the long lines. Pick your canteen, schedule a pickup slot, and track your order live.</p>
        </div>
        <button class="btn btn-dark btn-sm" id="open-orders-history-btn">🧾 Order History (${state.orders.length})</button>
      </div>

      <div class="vendor-strip">
        ${DATA.vendors.map((v) => `
          <button class="vendor-pill ${state.vendorFilter === v.id ? 'active' : ''}" data-vendor="${esc(v.id)}">
            <strong>${esc(v.name)}</strong>
            <small>${esc(v.subtitle)} · ${esc(v.eta)}</small>
          </button>
        `).join('')}
      </div>

      <div class="filter-row">
        <div class="chip-tabs">
          ${categories.map((cat) => `<button class="chip-tab ${state.foodCategory === cat ? 'active' : ''}" data-food-cat="${esc(cat)}">${esc(cat)}</button>`).join('')}
        </div>
      </div>

      <div class="canteen-layout">
        <div class="food-grid">
          ${items.map((item) => {
            const qty = state.cart[item.id] || 0;
            return `
              <article class="food-card">
                <div class="food-art" style="background:radial-gradient(circle at 50% 45%, ${esc(item.accent)}26, #14161A 72%);">
                  <span class="food-badge">${esc(item.badge)} · ${esc(item.eta)}</span>
                  <div style="font-size:3.5rem;filter:drop-shadow(0 10px 18px rgba(0,0,0,0.45));">${item.emoji}</div>
                </div>
                <div class="food-body">
                  <small style="color:var(--ink-subtle);font-weight:700;">${esc(item.vendorLabel)}</small>
                  <strong style="font-size:1.03rem;">${esc(item.name)}</strong>
                  <p style="margin:0;font-size:0.83rem;color:var(--ink-muted);">${esc(item.desc)}</p>
                  <div class="food-footer">
                    <span class="price-tag">${item.currency}${item.price}</span>
                    ${
                      qty > 0
                        ? `<div class="qty-stepper"><button data-cart-dec="${esc(item.id)}">−</button><strong>${qty}</strong><button data-cart-inc="${esc(item.id)}">+</button></div>`
                        : `<button class="btn btn-yellow btn-sm" data-cart-inc="${esc(item.id)}">+ Add to Cart</button>`
                    }
                  </div>
                </div>
              </article>
            `;
          }).join('')}
        </div>

        <aside class="cart-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div><span class="eyebrow">GROOV &amp; TACOMAYA FLOW</span><h3 style="margin:4px 0 0;font-family:var(--font-display);">My Canteen Cart</h3></div>
            <span class="interest-chip yellow">${getCartCount()} items</span>
          </div>
          <div class="chip-tabs">
            <button class="chip-tab ${state.fulfillment === 'pickup' ? 'active' : ''}" data-fulfill="pickup">🏃 Counter Pickup</button>
            <button class="chip-tab ${state.fulfillment === 'delivery' ? 'active' : ''}" data-fulfill="delivery">🛵 Campus Delivery</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div class="form-field" style="margin:0;"><label>Choose Date</label>
              <select id="order-date-select">
                <option ${state.orderDate === 'Today' ? 'selected' : ''}>Today</option>
                <option ${state.orderDate === 'Tomorrow' ? 'selected' : ''}>Tomorrow</option>
                <option ${state.orderDate === 'Fri · Finals' ? 'selected' : ''}>Fri · Finals</option>
              </select>
            </div>
            <div class="form-field" style="margin:0;"><label>Slot</label>
              <select id="order-slot-select">
                <option ${state.orderSlot === 'Within 20 mins' ? 'selected' : ''}>Within 20 mins</option>
                <option ${state.orderSlot === '1:00 PM Break' ? 'selected' : ''}>1:00 PM Break</option>
                <option ${state.orderSlot === '6:00 PM Evening' ? 'selected' : ''}>6:00 PM Evening</option>
              </select>
            </div>
          </div>
          <div>
            ${
              cartEntries.length
                ? cartEntries.map((item) => `
                  <div class="cart-item-row">
                    <div><strong style="font-size:0.88rem;display:block;">${item.emoji} ${esc(item.name)}</strong><small style="color:var(--ink-subtle);">₹${item.price} each</small></div>
                    <div class="qty-stepper"><button data-cart-dec="${esc(item.id)}">−</button><strong>${item.qty}</strong><button data-cart-inc="${esc(item.id)}">+</button></div>
                  </div>`).join('')
                : '<p style="color:var(--ink-subtle);font-size:0.86rem;margin:8px 0;">Your cart is empty.</p>'
            }
          </div>
          <div style="font-size:0.86rem;display:flex;flex-direction:column;gap:6px;padding-top:6px;">
            <div style="display:flex;justify-content:space-between;color:var(--ink-muted);"><span>Subtotal</span><span>₹${subtotal}</span></div>
            <div style="display:flex;justify-content:space-between;color:var(--ink-muted);"><span>Packaging</span><span>₹${packaging}</span></div>
            <div style="display:flex;justify-content:space-between;color:var(--ink-muted);"><span>Campus Delivery</span><span>₹${deliveryFee}</span></div>
            ${discount ? `<div style="display:flex;justify-content:space-between;color:#4ADE80;"><span>Student Combo Saved</span><span>−₹${discount}</span></div>` : ''}
            <div style="display:flex;justify-content:space-between;font-size:1.05rem;font-weight:800;padding-top:8px;border-top:1px solid var(--border);"><span>Total Payment</span><span style="color:var(--yellow);">₹${total}</span></div>
          </div>

          <div style="padding-top:4px;">
            <span class="eyebrow" style="font-size:0.66rem;margin-bottom:8px;">PAYMENT METHOD</span>
            <div class="chip-tabs">
              <button class="chip-tab ${state.paymentMethod === 'upi' ? 'active' : ''}" data-pay-method="upi">📱 Scan &amp; Pay (UPI QR)</button>
              <button class="chip-tab ${state.paymentMethod === 'cash' ? 'active' : ''}" data-pay-method="cash">💵 Pay at Counter</button>
            </div>
            ${
              state.paymentMethod === 'upi'
                ? `<div style="margin-top:10px;padding:10px 12px;border-radius:12px;background:rgba(242,232,82,0.08);border:1px solid rgba(242,232,82,0.28);display:flex;align-items:center;gap:10px;">
                    <img src="/assets/upi-qr.jpg" alt="UPI QR Preview" style="width:44px;height:44px;border-radius:8px;object-fit:cover;background:#fff;" />
                    <div style="min-width:0;flex:1;">
                      <strong style="font-size:0.8rem;display:block;color:var(--yellow);">DIVYANAH Jamwal</strong>
                      <small style="font-size:0.72rem;color:var(--ink-muted);display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">divayanshjamwal20071@okicici</small>
                    </div>
                  </div>`
                : ''
            }
          </div>

          <button class="btn btn-yellow" id="place-order-btn" ${cartEntries.length ? '' : 'disabled style="opacity:0.45;cursor:not-allowed;"'}>
            ${state.paymentMethod === 'upi' ? `Scan QR &amp; Pay ₹${total} →` : 'Place Canteen Order →'}
          </button>
        </aside>
      </div>
    `;
  }

  function renderMap() {
    const pins = getAllPins();
    const selected = pins.find((p) => p.id === state.selectedPinId) || pins[0];
    return `
      <div class="section-header">
        <div>
          <span class="eyebrow">NEXA LIVE MAP &amp; SECRET SPOTS</span>
          <h2>Explore What's Alive on Campus</h2>
          <p>Tap any pin to see active study sprints, secret rooftop jams, or fast canteen pickup points.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <div class="chip-tabs">
            <button class="chip-tab ${state.mapMode === 'map' ? 'active' : ''}" data-map-mode="map">Map</button>
            <button class="chip-tab ${state.mapMode === 'list' ? 'active' : ''}" data-map-mode="list">List</button>
          </div>
          <button class="btn btn-yellow btn-sm" id="open-drop-pin-btn">+ Drop Meetup Pin</button>
        </div>
      </div>

      ${
        state.mapMode === 'map'
          ? `<div class="map-layout">
            <div class="campus-map-canvas">
              ${renderCampusSvgMap(pins, true)}
              ${pins.map((p) => `
                <button class="map-pin-btn ${p.id === selected.id ? 'selected' : ''}" style="left:${p.x}%;top:${p.y}%;" data-select-pin="${esc(p.id)}">
                  <span>${esc(p.title.split(' ')[0])}</span>
                  <span class="pin-count">${esc(p.badge)}</span>
                </button>`).join('')}
            </div>
            <aside class="surface-card" style="position:sticky;top:84px;">
              <span class="eyebrow">${esc(selected.type)}</span>
              <h3 style="margin:0;font-family:var(--font-display);font-size:1.35rem;">${esc(selected.title)}</h3>
              <div class="interest-chips"><span class="interest-chip yellow">👥 ${selected.activePeople} students here</span><span class="interest-chip">📍 Verified Spot</span></div>
              <p style="margin:0;color:var(--ink-muted);font-size:0.92rem;">${esc(selected.summary)}</p>
              <div style="display:flex;gap:10px;padding-top:8px;">
                <button class="btn btn-yellow" style="flex:1;" data-view="${esc(selected.targetView || 'circles')}">${esc(selected.actionLabel || 'Open Section')} →</button>
                <button class="btn btn-dark" id="checkin-pin-btn">Check In ✓</button>
              </div>
              <hr style="border:none;border-top:1px solid var(--border);margin:6px 0;" />
              <div style="display:flex;flex-direction:column;gap:8px;">
                ${pins.map((p) => `
                  <button class="surface-card" style="padding:10px 14px;text-align:left;border-color:${p.id === selected.id ? 'var(--yellow)' : 'var(--border)'};" data-select-pin="${esc(p.id)}">
                    <div style="display:flex;justify-content:space-between;align-items:center;"><strong style="font-size:0.88rem;">${esc(p.title)}</strong><span class="interest-chip yellow">${esc(p.badge)}</span></div>
                  </button>`).join('')}
              </div>
            </aside>
          </div>`
          : `<div class="cards-3">
            ${pins.map((p) => `
              <article class="surface-card">
                <div style="display:flex;justify-content:space-between;align-items:center;"><span class="interest-chip yellow">${esc(p.type)}</span><span style="font-size:0.8rem;color:#4ADE80;font-weight:700;">● ${p.activePeople} active</span></div>
                <h3 style="margin:0;font-family:var(--font-display);">${esc(p.title)}</h3>
                <p style="margin:0;color:var(--ink-muted);font-size:0.88rem;">${esc(p.summary)}</p>
                <button class="btn btn-yellow btn-sm" data-view="${esc(p.targetView || 'circles')}">${esc(p.actionLabel || 'Go')} →</button>
              </article>`).join('')}
          </div>`
      }
    `;
  }

  function render() {
    const root = document.getElementById('main-content');
    if (state.view === 'home') root.innerHTML = renderHome();
    else if (state.view === 'chat') root.innerHTML = renderChat();
    else if (state.view === 'circles') root.innerHTML = renderCircles();
    else if (state.view === 'befriend') root.innerHTML = renderBefriend();
    else if (state.view === 'study') root.innerHTML = renderStudy();
    else if (state.view === 'food') root.innerHTML = renderFood();
    else if (state.view === 'map') root.innerHTML = renderMap();
    attachViewListeners();
    if (state.view === 'chat') {
      const area = document.getElementById('dm-messages-area');
      if (area) area.scrollTop = area.scrollHeight;
    }
  }

  let modalLocked = false;

  function openModal(html, locked = false) {
    modalLocked = locked;
    document.getElementById('app-modal-body').innerHTML = html;
    document.getElementById('app-modal').classList.remove('hidden');
  }

  function closeModal() {
    modalLocked = false;
    document.getElementById('app-modal').classList.add('hidden');
  }

  function openStudentModal(studentId) {
    const s = getUser(studentId);
    if (!s) return;
    const connected = state.followedStudents.includes(s.id);
    openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <span class="eyebrow">${esc(s.handle)}</span>
        <button class="close-btn" id="modal-close-x">✕</button>
      </div>
      <div style="display:flex;align-items:center;gap:16px;margin-bottom:16px;">
        <div class="avatar-lg" style="background:${esc(s.color || '#F2E852')};">${esc(s.avatar)}</div>
        <div>
          <h2 style="margin:0;font-family:var(--font-display);">${esc(s.name)}</h2>
          <small style="color:var(--yellow);font-weight:700;">${esc(s.faculty)}</small>
          <div style="font-size:0.78rem;color:var(--ink-subtle);margin-top:3px;">${s.mutuals || 3} mutual friends · Campus Verified</div>
        </div>
      </div>
      <div style="display:flex;gap:10px;margin-bottom:18px;">
        <button class="btn ${connected ? 'btn-green' : 'btn-yellow'}" style="flex:1;" id="modal-follow-btn">
          ${connected ? '✓ Connected' : 'Follow'}
        </button>
        <button class="btn btn-dark" style="flex:1;" id="modal-message-btn">💬 1-on-1 Chat</button>
      </div>
      <span class="eyebrow" style="font-size:0.68rem;">ABOUT</span>
      <p style="color:var(--ink-muted);margin:6px 0 16px;">${esc(s.about)}</p>
      <span class="eyebrow" style="font-size:0.68rem;">INTERESTS</span>
      <div class="interest-chips" style="margin-top:8px;">
        ${(s.interests || []).map((i, idx) => `<span class="interest-chip ${idx < 2 ? 'yellow' : ''}">${esc(i)}</span>`).join('')}
      </div>
    `);
    document.getElementById('modal-close-x').onclick = closeModal;
    document.getElementById('modal-follow-btn').onclick = () => {
      toggleFollowStudent(s.id);
      openStudentModal(s.id);
    };
    document.getElementById('modal-message-btn').onclick = () => {
      closeModal();
      setView('chat', s.id);
    };
  }

  function syncAuthScreen() {
    const loginPage = document.getElementById('login-page');
    const appShell = document.getElementById('app-shell');
    const logged = isLoggedIn();
    if (loginPage) loginPage.classList.toggle('hidden', logged);
    if (appShell) appShell.classList.toggle('hidden', !logged);
  }

  async function loginByEmail(rawEmail, remember = false) {
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast('Please enter a valid Email ID (e.g. name@campus.edu)');
      return;
    }

    if (location.protocol.startsWith('http')) {
      try {
        const res = await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email })
        });
        const data = await res.json();
        if (!res.ok) {
          toast(data.error || 'Login failed');
          return;
        }
        state.users = data.users;
        state.currentUserId = data.user.id;
        if (remember) localStorage.setItem(REMEMBER_USER_KEY, data.user.id);
        else localStorage.removeItem(REMEMBER_USER_KEY);
        if (state.activeDmPeerId === state.currentUserId) {
          const peer = getPeers()[0];
          if (peer) state.activeDmPeerId = peer.id;
        }
        persistLocal();
        syncAuthScreen();
        connectSse();
        updateChrome();
        closeModal();
        render();
        if (state.view === 'chat') markPeerRead(state.activeDmPeerId);
        toast(`Signed in as ${data.user.email}`);
        return;
      } catch {
        // Fallback offline
      }
    }

    let user = state.users.find((u) => String(u.email || '').toLowerCase() === email);
    if (!user) {
      const localPart = email.split('@')[0];
      const parts = localPart.replace(/[._-]+/g, ' ').trim().split(/\s+/).filter(Boolean);
      const name = parts.length ? parts.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') : 'Campus Student';
      user = {
        id: 'user-' + Date.now(),
        name,
        email,
        age: 20,
        handle: '@' + localPart.toLowerCase(),
        avatar: (parts.length >= 2 ? parts[0][0] + parts[1][0] : localPart.slice(0, 2)).toUpperCase(),
        faculty: 'Campus Student · Verified Email',
        about: `Signed in via ${email}`,
        interests: ['Campus Life'],
        color: '#F2E852'
      };
      state.users.push(user);
    }
    state.currentUserId = user.id;
    if (remember) localStorage.setItem(REMEMBER_USER_KEY, user.id);
    else localStorage.removeItem(REMEMBER_USER_KEY);
    persistLocal();
    syncAuthScreen();
    updateChrome();
    closeModal();
    render();
    toast(`Signed in as ${user.email}`);
  }

  function openEmailLoginModal(requireAuth = false) {
    const logged = isLoggedIn();
    const me = getCurrentUser();
    openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <div>
          <span class="eyebrow">EMAIL ID LOGIN · NO PASSWORD NEEDED</span>
          <h2 style="margin:4px 0 0;font-family:var(--font-display);">${logged ? 'Switch Email Account' : 'Sign In to NEXA Campus'}</h2>
        </div>
        ${requireAuth ? '' : '<button class="close-btn" id="modal-close-x">✕</button>'}
      </div>

      ${
        logged
          ? `<div class="surface-card" style="padding:12px 14px;margin-bottom:14px;border-color:rgba(242,232,82,0.4);background:var(--yellow-soft);">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                <div style="display:flex;align-items:center;gap:10px;">
                  <div class="avatar-lg" style="width:38px;height:38px;border-radius:12px;font-size:0.86rem;background:${esc(me.color || '#F2E852')};">${esc(me.avatar)}</div>
                  <div>
                    <strong style="display:block;font-size:0.9rem;">${esc(me.name)}</strong>
                    <small style="color:var(--yellow);font-weight:700;">${esc(me.email || me.handle)}</small>
                  </div>
                </div>
                <button type="button" class="btn btn-dark btn-sm" id="sign-out-btn">Sign Out</button>
              </div>
            </div>`
          : `<p style="font-size:0.86rem;color:var(--ink-muted);margin:0 0 14px;">
              Enter your Email ID to access 1-on-1 Chat, Circles, StudyBuddy, and Canteen Ordering.
            </p>`
      }

      <form id="email-login-form">
        <div class="form-field">
          <label for="login-email-input">Email ID</label>
          <input id="login-email-input" type="email" name="email" placeholder="e.g. yourname@campus.edu" value="" required autocomplete="email" autofocus />
        </div>
        <button type="submit" class="btn btn-yellow" style="width:100%;">Continue with Email ID →</button>
      </form>
    `, requireAuth);

    const closeBtn = document.getElementById('modal-close-x');
    if (closeBtn) closeBtn.onclick = closeModal;

    const signOutBtn = document.getElementById('sign-out-btn');
    if (signOutBtn) {
      signOutBtn.onclick = () => {
        if (sseSource) {
          sseSource.close();
          sseSource = null;
        }
        state.currentUserId = null;
        localStorage.removeItem(REMEMBER_USER_KEY);
        persistLocal();
        closeModal();
        syncAuthScreen();
        updateChrome();
        const lpEmail = document.getElementById('login-page-email');
        if (lpEmail) {
          lpEmail.value = '';
          lpEmail.focus();
        }
        toast('Signed out');
      };
    }

    document.getElementById('email-login-form').onsubmit = (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email-input').value;
      loginByEmail(email, true);
    };
  }

  function openAccountModal() {
    openEmailLoginModal(false);
  }

  function openCreateCircleModal() {
    openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h2 style="margin:0;font-family:var(--font-display);">Launch a Campus Circle</h2>
        <button class="close-btn" id="modal-close-x">✕</button>
      </div>
      <form id="create-circle-form">
        <div class="form-field"><label>Circle Name</label><input name="name" placeholder="e.g. Rooftop Film Club" required /></div>
        <div class="form-field"><label>Category</label>
          <select name="category"><option>Creative</option><option>Food &amp; Hangout</option><option>Academics</option><option>Tech</option><option>Campus Life</option><option>Lifestyle</option></select>
        </div>
        <div class="form-field"><label>Emoji Icon</label><input name="emoji" value="✨" maxlength="4" /></div>
        <div class="form-field"><label>Meetup Spot</label><input name="location" placeholder="Student Union / South Quad" required /></div>
        <div class="form-field"><label>Description</label><textarea name="description" rows="2" required></textarea></div>
        <button type="submit" class="btn btn-yellow" style="width:100%;">Create Circle →</button>
      </form>
    `);
    document.getElementById('modal-close-x').onclick = closeModal;
    document.getElementById('create-circle-form').onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const id = 'circle-' + Date.now();
      state.customCircles.unshift({
        id,
        name: String(fd.get('name')).trim(),
        category: String(fd.get('category')),
        emoji: String(fd.get('emoji')).trim() || '✨',
        members: 1,
        activeNow: 1,
        location: String(fd.get('location')).trim(),
        nextMeetup: 'Starting Soon',
        description: String(fd.get('description')).trim(),
        tags: ['New Circle', 'Open']
      });
      state.joinedCircles.push(id);
      persistLocal();
      updateChrome();
      closeModal();
      render();
      toast('New campus circle launched!');
    };
  }

  function openCreateRoomModal() {
    openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h2 style="margin:0;font-family:var(--font-display);">Host a StudyBuddy Room</h2>
        <button class="close-btn" id="modal-close-x">✕</button>
      </div>
      <form id="create-room-form">
        <div class="form-field"><label>Room Title</label><input name="title" placeholder="e.g. Operating Systems Midterm Prep" required /></div>
        <div class="form-field"><label>Subject</label><input name="subject" placeholder="Computer Science" required /></div>
        <div class="form-field"><label>Focus Mode</label><select name="mode"><option>25m Pomodoro</option><option>50m Deep Focus</option><option>Lo-Fi Co-work</option></select></div>
        <button type="submit" class="btn btn-yellow" style="width:100%;">Open Study Room →</button>
      </form>
    `);
    document.getElementById('modal-close-x').onclick = closeModal;
    document.getElementById('create-room-form').onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const id = 'room-' + Date.now();
      state.customRooms.unshift({
        id,
        title: String(fd.get('title')).trim(),
        host: getCurrentUser().name,
        subject: String(fd.get('subject')).trim(),
        seatsUsed: 1,
        seatsMax: 20,
        mode: String(fd.get('mode')),
        tags: ['Live Now', 'Open']
      });
      state.joinedRooms.push(id);
      persistLocal();
      closeModal();
      render();
      toast('StudyBuddy room is now live!');
    };
  }

  function openDropPinModal() {
    openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h2 style="margin:0;font-family:var(--font-display);">Drop a Campus Map Pin</h2>
        <button class="close-btn" id="modal-close-x">✕</button>
      </div>
      <form id="drop-pin-form">
        <div class="form-field"><label>Spot Title</label><input name="title" placeholder="e.g. Midnight Ramen & Sketching" required /></div>
        <div class="form-field"><label>Spot Type</label><select name="type"><option>Hangout</option><option>Study Room</option><option>Secret Spot</option><option>Food Pickup</option></select></div>
        <div class="form-field"><label>What's happening?</label><textarea name="summary" rows="2" required></textarea></div>
        <button type="submit" class="btn btn-yellow" style="width:100%;">Pin to Live Map →</button>
      </form>
    `);
    document.getElementById('modal-close-x').onclick = closeModal;
    document.getElementById('drop-pin-form').onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const id = 'pin-' + Date.now();
      state.customPins.push({
        id,
        title: String(fd.get('title')).trim(),
        type: String(fd.get('type')),
        badge: 'NEW',
        x: Math.floor(22 + Math.random() * 58),
        y: Math.floor(22 + Math.random() * 56),
        activePeople: 1,
        summary: String(fd.get('summary')).trim(),
        actionLabel: 'Open Circles',
        targetView: 'circles'
      });
      state.selectedPinId = id;
      persistLocal();
      closeModal();
      render();
      toast('Your meetup pin is live on the map!');
    };
  }

  function openOrdersHistoryModal() {
    openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <div><span class="eyebrow">CANTIFY &amp; GROOV TRANSACTIONS</span><h2 style="margin:4px 0 0;font-family:var(--font-display);">Your Canteen Orders</h2></div>
        <button class="close-btn" id="modal-close-x">✕</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:12px;">
        ${state.orders.map((o) => `
          <div class="surface-card" style="padding:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;"><strong>Order #${esc(o.id)}</strong><span class="interest-chip yellow">${esc(o.status)}</span></div>
            <small style="color:var(--ink-muted);">${esc(o.date)} · ${esc(o.fulfillment)}</small>
            ${o.paymentMethod ? `<small style="color:var(--ink-subtle);">Paid via ${esc(o.paymentMethod)}</small>` : ''}
            <div style="font-size:0.86rem;">${o.items.map((i) => `${i.qty}× ${esc(i.name)}`).join(', ')}</div>
            <strong style="color:var(--yellow);">Total Paid: ₹${o.total}</strong>
          </div>`).join('')}
      </div>
    `);
    document.getElementById('modal-close-x').onclick = closeModal;
  }

  function finalizeOrder(paymentLabel, utrRef) {
    const entries = Object.entries(state.cart)
      .filter(([, q]) => q > 0)
      .map(([id, qty]) => {
        const item = DATA.foodItems.find((f) => f.id === id);
        return item ? { name: item.name, qty, price: item.price } : null;
      })
      .filter(Boolean);
    if (!entries.length) return;
    const subtotal = entries.reduce((s, i) => s + i.price * i.qty, 0);
    const total = Math.max(0, subtotal + 10 + (state.fulfillment === 'delivery' ? 20 : 0) - (subtotal >= 250 ? 25 : 0));
    const orderId = 'NX-' + Math.floor(100000 + Math.random() * 900000);
    const newOrder = {
      id: orderId,
      date: `${state.orderDate} · ${state.orderSlot}`,
      items: entries,
      total,
      fulfillment: state.fulfillment === 'pickup' ? 'Counter Pickup · Main Canteen' : 'Campus Delivery (Within 30 mins)',
      paymentMethod: utrRef ? `${paymentLabel} (Ref: ${utrRef})` : paymentLabel,
      status: 'Order Confirmed'
    };
    state.orders.unshift(newOrder);
    state.cart = {};
    persistLocal();
    updateChrome();
    render();
    openModal(`
      <div style="text-align:center;">
        <div style="width:62px;height:62px;border-radius:50%;background:var(--green-soft);color:#4ADE80;font-size:1.8rem;display:grid;place-items:center;margin:0 auto 12px;">✓</div>
        <span class="eyebrow">GROOV · TACOMAYA CHECKOUT</span>
        <h2 style="margin:6px 0 8px;font-family:var(--font-display);">Order Placed Successfully!</h2>
        <p style="color:var(--ink-muted);margin:0 0 16px;">Your kitchen is prepping right now. Show Order ID <strong>#${esc(orderId)}</strong> at pickup.</p>
        <div class="surface-card" style="text-align:left;margin-bottom:16px;">
          <div style="display:flex;justify-content:space-between;"><span>Order ID</span><strong>#${esc(orderId)}</strong></div>
          <div style="display:flex;justify-content:space-between;"><span>Slot</span><strong>${esc(newOrder.date)}</strong></div>
          <div style="display:flex;justify-content:space-between;"><span>Method</span><strong>${esc(newOrder.fulfillment)}</strong></div>
          <div style="display:flex;justify-content:space-between;"><span>Payment</span><strong>${esc(newOrder.paymentMethod)}</strong></div>
          <div style="display:flex;justify-content:space-between;"><span>Total Paid</span><strong style="color:var(--yellow);">₹${total}</strong></div>
        </div>
        <button class="btn btn-yellow" style="width:100%;" id="modal-close-x">Continue Exploring Campus</button>
      </div>
    `);
    document.getElementById('modal-close-x').onclick = closeModal;
  }

  function placeOrder() {
    const entries = Object.entries(state.cart)
      .filter(([, q]) => q > 0)
      .map(([id, qty]) => {
        const item = DATA.foodItems.find((f) => f.id === id);
        return item ? { name: item.name, qty, price: item.price } : null;
      })
      .filter(Boolean);
    if (!entries.length) return;

    if (state.paymentMethod === 'cash') {
      finalizeOrder('Cash at Counter');
      return;
    }

    const subtotal = entries.reduce((s, i) => s + i.price * i.qty, 0);
    const total = Math.max(0, subtotal + 10 + (state.fulfillment === 'delivery' ? 20 : 0) - (subtotal >= 250 ? 25 : 0));

    openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <div>
          <span class="eyebrow">SCAN TO PAY WITH ANY UPI APP</span>
          <h2 style="margin:4px 0 0;font-family:var(--font-display);">Pay ₹${total} via UPI QR</h2>
        </div>
        <button class="close-btn" id="modal-close-x">✕</button>
      </div>
      <div style="background:#FFFFFF;border-radius:20px;padding:16px;text-align:center;margin-bottom:14px;color:#111827;">
        <img src="/assets/upi-qr.jpg" alt="UPI QR Code for DIVYANAH Jamwal" style="width:100%;max-width:290px;border-radius:12px;display:block;margin:0 auto;" />
        <div style="margin-top:8px;font-size:0.84rem;font-weight:700;color:#111827;">DIVYANAH Jamwal</div>
        <div style="display:flex;align-items:center;justify-content:center;gap:8px;margin-top:4px;flex-wrap:wrap;">
          <code style="background:#F3F4F6;color:#111827;padding:4px 8px;border-radius:8px;font-size:0.8rem;">divayanshjamwal20071@okicici</code>
          <button type="button" id="copy-upi-btn" style="background:#111317;color:#F2E852;padding:4px 10px;border-radius:999px;font-size:0.75rem;font-weight:700;">Copy UPI ID</button>
        </div>
      </div>
      <div class="form-field">
        <label>UPI Transaction / UTR Reference (optional)</label>
        <input id="upi-utr-input" placeholder="e.g. 432819048211" />
      </div>
      <div style="display:flex;gap:10px;">
        <button class="btn btn-dark" id="qr-cancel-btn" style="flex:1;">Back</button>
        <button class="btn btn-yellow" id="qr-confirm-paid-btn" style="flex:2;">I've Paid ₹${total} · Confirm Order ✓</button>
      </div>
    `);

    document.getElementById('modal-close-x').onclick = closeModal;
    document.getElementById('qr-cancel-btn').onclick = closeModal;
    document.getElementById('copy-upi-btn').onclick = () => {
      if (navigator.clipboard) {
        navigator.clipboard.writeText('divayanshjamwal20071@okicici').catch(() => {});
      }
      toast('Copied UPI ID: divayanshjamwal20071@okicici');
    };
    document.getElementById('qr-confirm-paid-btn').onclick = () => {
      const utr = document.getElementById('upi-utr-input').value.trim();
      finalizeOrder('UPI QR (divayanshjamwal20071@okicici)', utr);
    };
  }

  function toggleFollowStudent(id) {
    if (state.followedStudents.includes(id)) {
      state.followedStudents = state.followedStudents.filter((x) => x !== id);
      toast('Removed connection');
    } else {
      state.followedStudents.push(id);
      state.skippedStudents = state.skippedStudents.filter((x) => x !== id);
      toast('Connected! Open 1-on-1 Chat to say hi ⚡');
    }
    persistLocal();
    updateChrome();
    render();
  }

  function renderChatDrawer() {
    const threads = getAllCircles()
      .filter((c) => state.joinedCircles.includes(c.id))
      .map((c) => ({ id: c.id, label: `${c.emoji} ${c.name.split(' ')[0]}` }));

    if (!threads.some((t) => t.id === state.activeDrawerThreadId) && threads.length) {
      state.activeDrawerThreadId = threads[0].id;
    }

    const tabsEl = document.getElementById('chat-thread-tabs');
    tabsEl.innerHTML = threads
      .map(
        (t) =>
          `<button class="chip-tab ${t.id === state.activeDrawerThreadId ? 'active' : ''}" data-drawer-thread="${esc(t.id)}">${esc(t.label)}</button>`
      )
      .join('');

    tabsEl.querySelectorAll('[data-drawer-thread]').forEach((btn) => {
      btn.onclick = () => {
        state.activeDrawerThreadId = btn.dataset.drawerThread;
        renderChatDrawer();
      };
    });

    const listEl = document.getElementById('chat-messages-list');
    const msgs = state.circleMessages[state.activeDrawerThreadId] || [];
    listEl.innerHTML = msgs.length
      ? msgs
          .map(
            (m) => `
          <div class="msg-bubble ${m.senderId === state.currentUserId ? 'me' : ''}">
            <span class="msg-meta">${esc(m.senderName)} · ${formatTime(m.timestamp)}</span>
            ${esc(m.text)}
          </div>
        `
          )
          .join('')
      : '<p style="color:var(--ink-subtle);text-align:center;margin-top:40px;">No circle messages yet — say hi!</p>';
    listEl.scrollTop = listEl.scrollHeight;
  }

  function openChatDrawer(threadId) {
    if (threadId) state.activeDrawerThreadId = threadId;
    renderChatDrawer();
    document.getElementById('chat-drawer').classList.remove('hidden');
  }

  function closeChatDrawer() {
    document.getElementById('chat-drawer').classList.add('hidden');
  }

  function togglePomodoro() {
    if (state.pomodoro.running) {
      clearInterval(timerHandle);
      timerHandle = null;
      state.pomodoro.running = false;
    } else {
      state.pomodoro.running = true;
      timerHandle = setInterval(() => {
        if (state.pomodoro.remainingSec > 0) {
          state.pomodoro.remainingSec -= 1;
          const el = document.getElementById('pomodoro-display');
          if (el) el.textContent = formatTimer(state.pomodoro.remainingSec);
        } else {
          clearInterval(timerHandle);
          timerHandle = null;
          state.pomodoro.running = false;
          toast('Study sprint complete! Time for a 5 min break 🎉');
          render();
        }
      }, 1000);
    }
    render();
  }

  function attachViewListeners() {
    document.querySelectorAll('[data-view]').forEach((el) => {
      el.onclick = () => setView(el.dataset.view);
    });
    document.querySelectorAll('[data-open-dm]').forEach((el) => {
      el.onclick = () => setView('chat', el.dataset.openDm);
    });
    document.querySelectorAll('[data-open-drawer-thread]').forEach((b) => {
      b.onclick = () => openChatDrawer(b.dataset.openDrawerThread);
    });

    // 1-on-1 Chat listeners
    const dmSwitchBtn = document.getElementById('dm-switch-account-btn');
    if (dmSwitchBtn) dmSwitchBtn.onclick = openAccountModal;
    const dmSecondTabBtn = document.getElementById('dm-open-second-tab-btn');
    if (dmSecondTabBtn) {
      dmSecondTabBtn.onclick = () => {
        window.open(location.href, '_blank');
        toast('Opened 2nd tab! Switch account there to chat 1-on-1.');
      };
    }
    document.querySelectorAll('[data-dm-peer]').forEach((b) => {
      b.onclick = () => {
        state.activeDmPeerId = b.dataset.dmPeer;
        state.replyingTo = null;
        persistLocal();
        markPeerRead(state.activeDmPeerId);
        render();
      };
    });
    document.querySelectorAll('[data-dm-filter]').forEach((b) => {
      b.onclick = () => {
        state.dmFilter = b.dataset.dmFilter;
        render();
      };
    });
    const dmSearch = document.getElementById('dm-search-input');
    if (dmSearch) {
      dmSearch.oninput = (e) => {
        state.dmSearch = e.target.value;
        render();
        const ref = document.getElementById('dm-search-input');
        if (ref) {
          ref.focus();
          ref.setSelectionRange(ref.value.length, ref.value.length);
        }
      };
    }
    const dmForm = document.getElementById('dm-send-form');
    if (dmForm) {
      dmForm.onsubmit = (e) => {
        e.preventDefault();
        const input = document.getElementById('dm-message-input');
        const text = input.value.trim();
        if (!text || !state.activeDmPeerId) return;
        input.value = '';
        sendDirectMessage(state.activeDmPeerId, text);
      };
    }
    const dmInput = document.getElementById('dm-message-input');
    if (dmInput) {
      dmInput.oninput = () => {
        const now = Date.now();
        if (now - typingCooldown > 1500 && location.protocol.startsWith('http') && state.activeDmPeerId) {
          typingCooldown = now;
          fetch('/api/typing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fromId: state.currentUserId, toId: state.activeDmPeerId, isTyping: true })
          }).catch(() => {});
        }
      };
    }
    document.querySelectorAll('[data-dm-quick]').forEach((b) => {
      b.onclick = () => sendDirectMessage(state.activeDmPeerId, b.dataset.dmQuick);
    });
    document.querySelectorAll('[data-dm-invite]').forEach((b) => {
      b.onclick = () => {
        const type = b.dataset.dmInvite;
        const card =
          type === 'study'
            ? { title: '📚 StudyBuddy Sprint Invite', subtitle: 'Central Library 3F · 25m Pomodoro', cta: 'Join Room', targetView: 'study' }
            : { title: '🌯 Canteen Group Split', subtitle: 'UniConnect Grill · Loaded Shawarma', cta: 'Open Menu', targetView: 'food' };
        sendDirectMessage(state.activeDmPeerId, type === 'study' ? 'Want to study together?' : 'Up for splitting a canteen order?', card);
      };
    });
    document.querySelectorAll('[data-reply-msg]').forEach((b) => {
      b.onclick = () => {
        const thread = getDmThread(state.activeDmPeerId);
        const target = thread.find((m) => m.id === b.dataset.replyMsg);
        if (!target) return;
        const sender = getUser(target.fromId);
        state.replyingTo = {
          id: target.id,
          senderName: sender ? sender.name : 'Student',
          text: target.text || (target.card ? target.card.title : '')
        };
        renderChatPreservingInput();
      };
    });
    const cancelReply = document.getElementById('dm-cancel-reply');
    if (cancelReply) {
      cancelReply.onclick = () => {
        state.replyingTo = null;
        renderChatPreservingInput();
      };
    }

    // Home search & actions
    const heroForm = document.getElementById('hero-search-form');
    if (heroForm) {
      heroForm.onsubmit = (e) => {
        e.preventDefault();
        state.heroSearch = document.getElementById('hero-search-input').value;
        render();
      };
    }
    const clearHero = document.getElementById('clear-hero-search');
    if (clearHero) clearHero.onclick = () => { state.heroSearch = ''; render(); };
    document.querySelectorAll('[data-quick-search]').forEach((b) => {
      b.onclick = () => { state.heroSearch = b.dataset.quickSearch; render(); };
    });
    document.querySelectorAll('[data-quick-add]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.quickAdd;
        state.cart[id] = (state.cart[id] || 0) + 1;
        persistLocal();
        updateChrome();
        toast('Added to canteen cart!');
      };
    });
    const heroEdit = document.getElementById('hero-edit-profile');
    if (heroEdit) heroEdit.onclick = openAccountModal;

    // Circles
    document.querySelectorAll('[data-circle-cat]').forEach((b) => {
      b.onclick = () => { state.circleCategory = b.dataset.circleCat; render(); };
    });
    const cSearch = document.getElementById('circle-search-input');
    if (cSearch) {
      cSearch.oninput = (e) => {
        state.circleSearch = e.target.value;
        render();
        const ref = document.getElementById('circle-search-input');
        if (ref) { ref.focus(); ref.setSelectionRange(ref.value.length, ref.value.length); }
      };
    }
    document.querySelectorAll('[data-toggle-circle]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.toggleCircle;
        if (state.joinedCircles.includes(id)) {
          state.joinedCircles = state.joinedCircles.filter((x) => x !== id);
          toast('Left circle');
        } else {
          state.joinedCircles.push(id);
          toast('Joined circle!');
        }
        persistLocal();
        updateChrome();
        render();
      };
    });
    const newCircleBtn = document.getElementById('open-create-circle-btn');
    if (newCircleBtn) newCircleBtn.onclick = openCreateCircleModal;

    // Befriend
    document.querySelectorAll('[data-follow-student]').forEach((b) => {
      b.onclick = () => toggleFollowStudent(b.dataset.followStudent);
    });
    document.querySelectorAll('[data-skip-student]').forEach((b) => {
      b.onclick = () => {
        state.skippedStudents.push(b.dataset.skipStudent);
        persistLocal();
        updateChrome();
        render();
      };
    });
    ['reset-swipes-btn', 'reset-swipes-btn-2'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.onclick = () => { state.skippedStudents = []; persistLocal(); updateChrome(); render(); };
    });
    const bSearch = document.getElementById('befriend-search-input');
    if (bSearch) {
      bSearch.oninput = (e) => {
        state.befriendSearch = e.target.value;
        render();
        const ref = document.getElementById('befriend-search-input');
        if (ref) { ref.focus(); ref.setSelectionRange(ref.value.length, ref.value.length); }
      };
    }
    document.querySelectorAll('[data-inspect-student]').forEach((b) => {
      b.onclick = () => openStudentModal(b.dataset.inspectStudent);
    });

    // StudyBuddy
    const pToggle = document.getElementById('pomo-toggle-btn');
    if (pToggle) pToggle.onclick = togglePomodoro;
    const pReset = document.getElementById('pomo-reset-btn');
    if (pReset) {
      pReset.onclick = () => {
        clearInterval(timerHandle);
        timerHandle = null;
        state.pomodoro.running = false;
        state.pomodoro.remainingSec = state.pomodoro.durationSec;
        render();
      };
    }
    document.querySelectorAll('[data-pomo-preset]').forEach((b) => {
      b.onclick = () => {
        const mins = Number(b.dataset.pomoPreset);
        clearInterval(timerHandle);
        timerHandle = null;
        state.pomodoro.running = false;
        state.pomodoro.durationSec = mins * 60;
        state.pomodoro.remainingSec = mins * 60;
        state.pomodoro.label = mins === 50 ? '50m Deep Work' : '25m Pomodoro';
        render();
      };
    });
    document.querySelectorAll('[data-toggle-room]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.toggleRoom;
        if (state.joinedRooms.includes(id)) state.joinedRooms = state.joinedRooms.filter((x) => x !== id);
        else { state.joinedRooms.push(id); toast('Entered StudyBuddy focus room! 📚'); }
        persistLocal();
        render();
      };
    });
    document.querySelectorAll('[data-download-guide]').forEach((b) => {
      b.onclick = () => toast(`Saved "${b.dataset.downloadGuide}" to your Study Kit!`);
    });
    const hostRoomBtn = document.getElementById('open-create-room-btn');
    if (hostRoomBtn) hostRoomBtn.onclick = openCreateRoomModal;

    // Food / Canteen
    document.querySelectorAll('[data-vendor]').forEach((b) => {
      b.onclick = () => { state.vendorFilter = b.dataset.vendor; render(); };
    });
    document.querySelectorAll('[data-food-cat]').forEach((b) => {
      b.onclick = () => { state.foodCategory = b.dataset.foodCat; render(); };
    });
    document.querySelectorAll('[data-cart-inc]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.cartInc;
        state.cart[id] = (state.cart[id] || 0) + 1;
        persistLocal();
        updateChrome();
        render();
      };
    });
    document.querySelectorAll('[data-cart-dec]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.cartDec;
        const next = (state.cart[id] || 0) - 1;
        if (next <= 0) delete state.cart[id];
        else state.cart[id] = next;
        persistLocal();
        updateChrome();
        render();
      };
    });
    document.querySelectorAll('[data-fulfill]').forEach((b) => {
      b.onclick = () => { state.fulfillment = b.dataset.fulfill; persistLocal(); render(); };
    });
    document.querySelectorAll('[data-pay-method]').forEach((b) => {
      b.onclick = () => { state.paymentMethod = b.dataset.payMethod; persistLocal(); render(); };
    });
    const dSel = document.getElementById('order-date-select');
    if (dSel) dSel.onchange = (e) => { state.orderDate = e.target.value; persistLocal(); };
    const sSel = document.getElementById('order-slot-select');
    if (sSel) sSel.onchange = (e) => { state.orderSlot = e.target.value; persistLocal(); };
    const placeBtn = document.getElementById('place-order-btn');
    if (placeBtn) placeBtn.onclick = placeOrder;
    const histBtn = document.getElementById('open-orders-history-btn');
    if (histBtn) histBtn.onclick = openOrdersHistoryModal;

    // Map
    document.querySelectorAll('[data-map-mode]').forEach((b) => {
      b.onclick = () => { state.mapMode = b.dataset.mapMode; render(); };
    });
    document.querySelectorAll('[data-select-pin]').forEach((b) => {
      b.onclick = () => { state.selectedPinId = b.dataset.selectPin; persistLocal(); render(); };
    });
    const dropPinBtn = document.getElementById('open-drop-pin-btn');
    if (dropPinBtn) dropPinBtn.onclick = openDropPinModal;
    const checkInBtn = document.getElementById('checkin-pin-btn');
    if (checkInBtn) checkInBtn.onclick = () => toast('Checked in! Nearby friends can see you here 📍');
  }

  // Global Chrome Listeners
  document.getElementById('open-chat-drawer-btn').onclick = () => openChatDrawer();
  document.getElementById('close-chat-drawer-btn').onclick = closeChatDrawer;
  document.getElementById('chat-drawer').onclick = (e) => {
    if (e.target.id === 'chat-drawer') closeChatDrawer();
  };
  document.getElementById('app-modal').onclick = (e) => {
    if (e.target.id === 'app-modal' && !modalLocked) closeModal();
  };
  document.getElementById('open-profile-btn').onclick = openAccountModal;

  document.getElementById('chat-send-form').onsubmit = async (e) => {
    e.preventDefault();
    const input = document.getElementById('chat-message-input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    const me = getCurrentUser();
    if (location.protocol.startsWith('http')) {
      const res = await fetch('/api/circle-msg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ circleId: state.activeDrawerThreadId, senderId: me.id, senderName: me.name, text })
      });
      if (res.ok) {
        const data = await res.json();
        if (!state.circleMessages[state.activeDrawerThreadId]) state.circleMessages[state.activeDrawerThreadId] = [];
        if (!state.circleMessages[state.activeDrawerThreadId].some((m) => m.id === data.message.id)) {
          state.circleMessages[state.activeDrawerThreadId].push(data.message);
        }
        renderChatDrawer();
      }
    }
  };

  const loginPageForm = document.getElementById('login-page-form');
  if (loginPageForm) {
    loginPageForm.onsubmit = (e) => {
      e.preventDefault();
      const email = document.getElementById('login-page-email').value;
      const remember = document.getElementById('login-remember-checkbox').checked;
      loginByEmail(email, remember);
    };
  }

  syncAuthScreen();
  updateChrome();
  render();
  bootstrapServer();
  connectSse();
})();
