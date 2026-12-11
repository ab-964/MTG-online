/**
 * Shared interface + the computer (mouse) layout: lobby, battlefields, hand,
 * menus, dialogs, dice, permission prompts. The phone layout lives in phone.js
 * and reuses the helpers exported at the bottom as window.MTGUI.
 */
(function () {
  'use strict';

  const E = window.MTGEngine;
  const I = window.MTGImporter;
  const { Store, HostSession, GuestSession } = window.MTGNet;

  /* =============================================================== utils */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sign = (n) => (n >= 0 ? `+${n}` : `${n}`);
  const large = (url) => (url ? url.replace('/normal/', '/large/') : url);
  const NAME_KEY = 'mtgtt.name';
  const DECKS_KEY = 'mtgtt.decks';
  const FX_KEY = 'mtgtt.cardEffects';
  const LAYOUT_KEY = 'mtgtt.layout';
  const VIEW_KEY = 'mtgtt.boardView';
  const BOLT = '<svg viewBox="0 0 16 16" class="ic"><path d="M9.5 1 3 9h4l-1 6 6.5-8h-4z" fill="currentColor"/></svg>';
  const SPARK = '<svg viewBox="0 0 16 16" class="ic"><path d="M8 1l1.6 5.4L15 8l-5.4 1.6L8 15l-1.6-5.4L1 8l5.4-1.6z" fill="currentColor"/></svg>';
  const ic = (d, extra = '') => `<svg viewBox="0 0 24 24" class="mic" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
  const ICONS = {
    field: ic('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18M12 3v18"/>'),
    zones: ic('<rect x="4" y="6" width="12" height="15" rx="2"/><path d="M8 3h10a2 2 0 0 1 2 2v13"/>'),
    eye: ic('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    grid: ic('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>'),
    log: ic('<path d="M4 6h16M4 12h16M4 18h10"/>'),
    zoomIn: ic('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/>'),
    zoomOut: ic('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8 11h6"/>'),
    fit: ic('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
    die: ic('<path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 7l5 9H7z"/>'),
    token: ic('<circle cx="12" cy="12" r="9"/><path d="M12 7l1.5 3.2 3.5.4-2.6 2.4.7 3.5L12 14.8 8.9 16.5l.7-3.5L7 10.6l3.5-.4z"/>'),
    prolif: ic('<path d="M21 12a9 9 0 0 1-15.5 6.2M3 12A9 9 0 0 1 18.5 5.8"/><path d="M18 2v4h-4M6 22v-4h4"/>'),
    undo: ic('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
    untap: ic('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
    deck: ic('<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 2h9a2 2 0 0 1 2 2v14"/>'),
    play: ic('<path d="M7 4l13 8-13 8z"/>'),
    link: ic('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
    gear: ic('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    help: ic('<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>'),
    leave: ic('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
    sword: ic('<path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/>'),
    hand: ic('<rect x="3" y="6" width="9" height="13" rx="1.5" transform="rotate(-10 7 12)"/><rect x="11" y="5" width="9" height="13" rx="1.5" transform="rotate(8 15 11)"/>'),
    library: ic('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6"/>'),
    back: ic('<path d="M15 18l-6-6 6-6"/>'),
  };
  const D20_SVG =
    '<svg viewBox="0 0 100 100" class="d20svg"><polygon points="50,3 93,27 93,73 50,97 7,73 7,27" class="d-out"/>' +
    '<polygon points="50,24 79,71 21,71" class="d-in"/>' +
    '<path d="M50,3L50,24M93,27L50,24M7,27L50,24M93,27L79,71M7,27L21,71M93,73L79,71M7,73L21,71M50,97L79,71M50,97L21,71" class="d-lines"/></svg>';

  function toast(msg, kind = '') {
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), kind === 'error' ? 5000 : 3200);
  }

  function relTime(ts) {
    if (!ts) return '';
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return new Date(ts).toLocaleDateString();
  }

  function downloadJSON(obj, filename) {
    const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  }

  function scryfallUrl(c) {
    if (c.scryfallUri) return c.scryfallUri;
    if (c.set && c.cn) return `https://scryfall.com/card/${encodeURIComponent(c.set)}/${encodeURIComponent(c.cn)}`;
    return `https://scryfall.com/search?q=${encodeURIComponent(`!"${c.name}"`)}`;
  }

  const isEquipLike = (c) => /\b(Equipment|Aura)\b/.test((c && c.typeLine) || '');
  const isLandCard = (c) => /\bLand\b/.test((c && (c.flipped && c.backTypeLine ? c.backTypeLine : c.typeLine)) || '') && !/\bCreature\b/.test((c && c.typeLine) || '');
  const isPermanentCard = (c) => /\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test((c && c.typeLine) || '');

  /* ============================================================= dialogs */

  /**
   * dialog({ title, body, buttons: [{label, value, primary, danger, cls}], wide, onMount(root, close) })
   * Resolves with { value, root } (value null if dismissed).
   */
  function dialog({ title, body = '', buttons = [{ label: 'Close', value: null }], wide = false, onMount, noDismiss = false }) {
    return new Promise((resolve) => {
      const bg = document.createElement('div');
      bg.className = 'modal-bg';
      bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog">
        <h3>${esc(title)}</h3><div class="mb">${body}</div>
        <div class="mf">${buttons
          .map((b, i) => `<button class="btn ${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''} ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`)
          .join('')}</div></div>`;
      const root = bg.querySelector('.modal');
      let done = false;
      const close = (value) => {
        if (done) return;
        done = true;
        bg.remove();
        document.removeEventListener('keydown', onKey, true);
        resolve({ value, root });
      };
      const onKey = (e) => {
        if (!document.body.contains(bg) || bg !== $('#modal-root').lastElementChild) return;
        if (e.key === 'Escape' && !noDismiss) {
          e.stopPropagation();
          close(null);
        } else if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.dataset.noenter) {
          const p = buttons.findIndex((b) => b.primary);
          if (p >= 0) {
            e.preventDefault();
            close(buttons[p].value);
          }
        }
      };
      if (!noDismiss)
        bg.addEventListener('pointerdown', (e) => {
          if (e.target === bg) close(null);
        });
      root.querySelector('.mf').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-i]');
        if (b) close(buttons[Number(b.dataset.i)].value);
      });
      document.addEventListener('keydown', onKey, true);
      $('#modal-root').appendChild(bg);
      if (onMount) onMount(root, close);
      const first = root.querySelector('input:not([type=checkbox]):not([type=color]), textarea, select');
      if (first && !U.phone) setTimeout(() => first.focus(), 30);
    });
  }

  async function askNumber(title, def = 1, label = '') {
    const { value, root } = await dialog({
      title,
      body: `<label class="form">${esc(label)}<input type="number" inputmode="numeric" value="${def}" id="dlg-num" /></label>`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: 'ok', primary: true }],
    });
    if (value !== 'ok') return null;
    const n = Number.parseInt(root.querySelector('#dlg-num').value, 10);
    return Number.isFinite(n) ? n : null;
  }

  async function askText(title, def = '', placeholder = '', label = '') {
    const { value, root } = await dialog({
      title,
      body: `<label class="form">${esc(label)}<input id="dlg-text" maxlength="80" value="${esc(def)}" placeholder="${esc(placeholder)}" /></label>`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: 'ok', primary: true }],
    });
    if (value !== 'ok') return null;
    return root.querySelector('#dlg-text').value.trim();
  }

  async function confirmBox(title, text, okLabel = 'OK', danger = false) {
    const { value } = await dialog({
      title,
      body: `<p style="margin:0">${text}</p>`,
      buttons: [{ label: 'Cancel', value: null }, { label: okLabel, value: 'ok', primary: !danger, danger }],
    });
    return value === 'ok';
  }

  /* =============================================================== lobby */

  function showLobby() {
    $('#lobby').hidden = false;
    $('#game').hidden = true;
    $('#phone').hidden = true;
    document.body.classList.remove('in-game');
    const name = Store.get(NAME_KEY) || '';
    for (const f of ['#host-form', '#join-form']) $(f).elements.name.value = name;

    const list = $('#hosted-list');
    const games = Store.listGames();
    list.innerHTML = games.length
      ? games
          .map(
            (g) => `<div class="hosted">
              <div class="meta"><b>${esc(g.name)}</b>
                <span class="muted small">Code <b style="display:inline;color:var(--accent);letter-spacing:2px">${esc(g.id)}</b> ·
                ${g.format === 'commander' ? 'Commander' : '60-card'} · ${g.players.map((p) => esc(p.name)).join(', ')} · ${relTime(g.updatedAt)}</span></div>
              <button class="btn primary" data-host="${esc(g.id)}">Open &amp; host</button>
              <button class="btn ghost" data-backup="${esc(g.id)}" title="Download a backup file">Backup</button>
              <button class="btn ghost" data-del="${esc(g.id)}" title="Delete">Delete</button>
            </div>`,
          )
          .join('')
      : '<p class="muted">No hosted games yet.</p>';

    renderHistory();
    if (window.MTGCloud) window.MTGCloud.onLobby();
  }

  /** Last 5 games on this device: who hosted, when, and a button to get back in. */
  function renderHistory() {
    const hist = Store.history().slice(0, 5);
    $('#recent-joins').innerHTML = '';
    $('#history-list').innerHTML = hist.length
      ? hist
          .map((h) => {
            const mine = h.role === 'host';
            const saved = mine && Store.loadGame(h.code);
            const btn = mine
              ? saved
                ? `<button class="btn primary" data-host="${esc(h.code)}">Host again</button>`
                : '<span class="muted small">Deleted</span>'
              : `<button class="btn primary" data-rejoin="${esc(h.code)}" data-name="${esc(h.name || '')}">Rejoin</button>`;
            return `<div class="hosted">
              <div class="meta"><b>${esc(h.gameName || h.code)}</b>
                <span class="muted small">${mine ? 'You hosted' : `Hosted by <b style="display:inline">${esc(h.host || '?')}</b>`} ·
                Code <b style="display:inline;color:var(--accent);letter-spacing:2px">${esc(h.code)}</b>${!mine && h.name ? ` · you were ${esc(h.name)}` : ''} · ${relTime(h.at)}</span></div>
              ${btn}
            </div>`;
          })
          .join('')
      : '<p class="muted">No games yet. Games you host or join show up here.</p>';
  }

  function setupLobby() {
    $('#host-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target.elements;
      const name = f.name.value.trim();
      if (!name) return;
      Store.set(NAME_KEY, name);
      const g = E.createGame({ name: f.game.value.trim() || `${name}'s game`, format: f.format.value });
      const { player } = E.joinGame(g, name);
      g.hostPlayerId = player.id;
      if (!Store.saveGame(g)) return toast('Could not save in this browser. Is private/incognito mode blocking storage?', 'error');
      location.href = `?host=${g.id}`;
    });
    $('#join-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target.elements;
      const name = f.name.value.trim();
      const code = f.code.value.trim().toUpperCase();
      if (!name || !code) return;
      Store.set(NAME_KEY, name);
      if (Store.loadGame(code)) return (location.href = `?host=${code}`);
      location.href = `?join=${code}`;
    });
    $('#lobby').addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.host) location.href = `?host=${b.dataset.host}`;
      if (b.dataset.rejoin) {
        if (b.dataset.name) Store.set(NAME_KEY, b.dataset.name);
        location.href = `?join=${b.dataset.rejoin}`;
      }
      if (b.dataset.backup) {
        const g = Store.loadGame(b.dataset.backup);
        if (g) {
          const imgs = window.MTGLibrary ? await window.MTGLibrary.loadGameImages(g.id) : null;
          if (imgs) g.images = { ...imgs, ...(g.images || {}) };
          downloadJSON(g, `mtg-game-${g.id}-${new Date().toISOString().slice(0, 10)}.json`);
        }
      }
      if (b.dataset.del) {
        if (await confirmBox('Delete game?', 'This permanently deletes the saved game from this browser.', 'Delete', true)) {
          Store.deleteGame(b.dataset.del);
          if (window.MTGLibrary) window.MTGLibrary.deleteGameImages(b.dataset.del);
          showLobby();
        }
      }
    });
    $('#btn-decks').onclick = () => window.MTGDecks && window.MTGDecks.open();
    $('#btn-lobby-settings').onclick = lobbySettingsDialog;
    $('#restore-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const g = JSON.parse(await file.text());
        if (!g || !g.id || !Array.isArray(g.players) || !g.cards || !g.hostPlayerId) throw new Error('not a game file');
        if (Store.loadGame(g.id) && !(await confirmBox('Overwrite?', `A game with code ${esc(g.id)} already exists here. Replace it with the backup?`, 'Replace')))
          return;
        if (window.MTGLibrary && g.images && Object.keys(g.images).length) {
          await window.MTGLibrary.saveGameImages(g.id, g.images);
          g.images = {};
        }
        Store.saveGame(g);
        toast(`Restored "${g.name}".`);
        showLobby();
      } catch (err) {
        toast(`That file isn't a valid game backup (${err.message}).`, 'error');
      }
    });
  }

  /* ============================================================= session */

  let session = null;
  let S = null; // latest view from the host
  let firstState = true;
  const views = {}; // battlefield camera per player id: {x, y, z, auto}
  let viewer = null; // open zone viewer state
  let hoveredId = null;
  let lastLogId = 0;
  let selectedOpp = null; // focus layout: which opponent is shown
  let boardView = Store.get(VIEW_KEY) || 'focus'; // 'focus' | 'grid'
  let mode = null; // { kind: 'proliferate'|'attach', ... }
  const renderHooks = [];

  /**
   * Custom art from Google Drive (MPCFill) is often a print file with a 1/8" bleed: 2.72 x 3.70 in around a
   * 2.48 x 3.46 in card. When such a picture loads, mark it so CSS trims the bleed. Pictures are never stretched.
   */
  const BLEED_RATIO = 2.72 / 3.7;
  document.addEventListener(
    'load',
    (e) => {
      const img = e.target;
      if (!img || img.tagName !== 'IMG' || !/drive\.google\.com\/thumbnail|googleusercontent\.com\/d\//.test(img.src)) return;
      const r = img.naturalWidth / img.naturalHeight;
      img.dataset.ratio = r.toFixed(3); // (CSS always trims the print border; this is just for checking)
    },
    true,
  );

  function onStatus({ level, text }) {
    for (const el of $$('.status-pill')) {
      el.classList.remove('good', 'warn', 'bad');
      el.classList.add(level);
      el.textContent = text;
      el.title = text;
    }
    U.status = { level, text };
  }

  /** Uploaded token pictures and chat GIFs, sent by the host once each. */
  const imgStore = {};
  function resolveImages(view) {
    for (const c of Object.values((view && view.cards) || {}))
      for (const k of ['img', 'backImg']) if (typeof c[k] === 'string' && c[k].startsWith('upl:')) c[k] = imgStore[c[k]] || null;
  }

  function onState(view) {
    if (view && view.now) clockOffset = view.now - Date.now();
    resolveImages(view);
    S = view;
    render();
    firstState = false;
  }

  function onMessage(msg) {
    if (msg.type === 'notify') toast(msg.text, 'error');
    if (msg.type === 'private' && msg.private) openViewerPrivate(msg.private);
    if (msg.type === 'effects') updateSavedDeckEffects(msg.name, msg.effects);
    if (msg.type === 'images') Object.assign(imgStore, msg.images || {});
  }

  const HINTED = new Set(['move', 'createToken', 'placeDie', 'clone', 'resolveReveal', 'unattach']);

  async function act(action) {
    if (!session) return { error: 'Not connected.' };
    if (S && HINTED.has(action.type) && action.x == null && !action.hint && (action.type !== 'move' || action.to === 'battlefield')) {
      const c = action.cardId ? getCard(action.cardId) : null;
      const pid = action.playerId || (c && c.zone === 'battlefield' ? c.zp : S.you);
      const h = viewCenter(pid);
      if (h) action.hint = h;
    }
    const r = (await session.act(action)) || {};
    if (r.error) toast(r.error, 'error');
    if (r.pending) toast(`Asked ${r.pending.waitingFor} for permission…`);
    return r;
  }

  async function startHost(code) {
    const g = Store.loadGame(code);
    if (!g) {
      showLobby();
      return toast(`No saved game with code ${code} in this browser. To join a friend's game, use "Join a friend's game".`, 'error');
    }
    // pictures for this game live in the database
    try {
      const imgs = window.MTGLibrary ? await window.MTGLibrary.loadGameImages(code) : null;
      if (imgs) g.images = { ...imgs, ...(g.images || {}) };
    } catch {
      /* ignore */
    }
    session = new HostSession(g, { onState, onStatus, onMessage });
    if (wantPhone() && !Store.get('mtgtt.phoneHostTip'))
      setTimeout(() => {
        Store.set('mtgtt.phoneHostTip', true);
        dialog({
          title: 'Hosting from a phone',
          body: `<p style="margin:0">Your phone <i>is</i> the game while you host, and phones pause pages that aren't on screen.</p>
            <p>Keep this page open with the screen on. Use <b>Copy invite / Share</b> in the menu: the share sheet sends the link without leaving the page. If you do switch apps, friends reconnect when you come back.</p>`,
          buttons: [{ label: 'Got it', value: null, primary: true }],
        });
      }, 800);
    U.session = session;
    showGame();
    session.start();
  }

  async function startJoin(code) {
    let name = Store.get(NAME_KEY) || (Store.getSeat(code) || {}).name;
    U.myName = name;
    if (!name) {
      name = await askText('Your name', '', 'e.g. Sam', 'Pick a name for this game');
      if (!name) return showLobby();
      Store.set(NAME_KEY, name);
    }
    showGame();
    session = new GuestSession(code, name, {
      onState,
      onStatus,
      onMessage,
      onNeedName: async () => {
        const n = await askText('Your name', '', '', 'Pick a name for this game');
        if (n) session.setName(n);
      },
      onJoinError: async (msg) => {
        toast(msg, 'error');
        const n = await askText('Pick another name', '', '', msg);
        if (n) session.setName(n);
      },
    });
    U.session = session;
    session.start();
  }

  function wantPhone() {
    const pref = Store.get(LAYOUT_KEY);
    if (pref === 'phone') return true;
    if (pref === 'desktop') return false;
    return window.matchMedia('(pointer: coarse)').matches;
  }

  function showGame() {
    $('#lobby').hidden = true;
    document.body.classList.add('in-game');
    U.phone = wantPhone();
    document.body.classList.toggle('phone-mode', U.phone);
    $('#game').hidden = U.phone;
    $('#phone').hidden = !U.phone;
    if (U.phone && window.MTGPhone) window.MTGPhone.init();
    try {
      if (localStorage.getItem('mtgtt.hideLog') === '1') $('#game').classList.add('no-log');
    } catch {
      /* ignore */
    }
  }

  /* ============================================================= render */

  const me = () => S && S.players.find((p) => p.id === S.you);
  const playerById = (id) => S && S.players.find((p) => p.id === id);
  const getCard = (id) => (S && S.cards[id]) || (viewer && viewer.map && viewer.map[id]) || null;

  /** Players in turn order starting with you. */
  function seatOrder() {
    const order = (S.order || S.players.map((p) => p.id)).filter((id) => playerById(id));
    const i = order.indexOf(S.you);
    return i < 0 ? order : order.slice(i).concat(order.slice(0, i));
  }

  function render() {
    if (!S) return;
    document.title = `${S.name} · MTG Tabletop`;
    if (!U.phone) renderDesktop();
    renderCombat();
    renderSetup();
    renderReveal();
    animateShuffles();
    renderRequests();
    renderModeBanner();
    if (viewer) renderViewer();
    for (const fn of renderHooks) fn(S);
    applyDefaults();
    checkWinner();
    checkDeath();
    tickTimers();
  }

  function renderDesktop() {
    $('#game-name').textContent = S.name;
    $('#btn-code').textContent = S.id;
    $('#btn-start').textContent = S.setup && S.setup.stage !== 'done' ? 'Restart game' : 'Start game';
    const mine = me();
    const seats = seatOrder();
    const opps = seats.filter((id) => id !== S.you).map(playerById);
    if (!opps.some((p) => p.id === selectedOpp)) selectedOpp = opps[0] ? opps[0].id : null;

    const grid = boardView === 'grid';
    const own = boardView === 'own';
    $('#btn-grid').textContent = grid ? 'One opponent' : 'All battlefields';
    $('#btn-own').textContent = own ? 'Show opponents' : 'My battlefield';
    $('#btn-own').classList.toggle('primary', own);
    $('#table').classList.toggle('own-mode', own);
    $('#grid').hidden = !grid;
    $('#opponents').hidden = grid;
    $('#me-area').hidden = grid;
    $('#table').classList.toggle('grid-mode', grid);

    // build / update every player's area
    for (const p of S.players) ensureArea(p);
    for (const el of $$('.player-area')) if (!playerById(el.dataset.pid)) el.remove();

    const park = $('#park');
    if (grid) {
      const n = seats.length;
      $('#grid').dataset.n = String(n);
      const cells = $$('#grid .cell');
      for (const c of cells) {
        c.classList.remove('log-cell');
        c.hidden = false;
      }
      seats.forEach((pid, i) => {
        const cell = $(`#grid .cell[data-slot="${i}"]`);
        const area = areaEl(pid);
        area.className = `player-area in-grid slot-${i}`;
        if (area.parentElement !== cell) cell.appendChild(area);
      });
      for (let i = n; i < 4; i++) {
        const cell = $(`#grid .cell[data-slot="${i}"]`);
        cell.hidden = !(n === 3 && i === 3);
      }
      const logCell = $('#grid .cell[data-slot="3"]');
      if (n === 3) {
        logCell.classList.add('log-cell');
        if ($('#sidebar').parentElement !== logCell) logCell.appendChild($('#sidebar'));
      } else if ($('#sidebar').parentElement !== $('#game')) $('#game').appendChild($('#sidebar'));
    } else {
      if ($('#sidebar').parentElement !== $('#game')) $('#game').appendChild($('#sidebar'));
      for (const p of S.players) {
        const area = areaEl(p.id);
        area.className = 'player-area';
        let home = park;
        if (p.id === S.you) home = $('#me-area');
        else if (p.id === selectedOpp && !own) home = $('#opponents');
        if (area.parentElement !== home) home.appendChild(area);
      }
    }
    for (const p of S.players) fillArea(p, opps.length);
    for (const p of S.players) if (views[p.id] && views[p.id].auto) fitView(p.id, true);
    for (const p of S.players) {
      const a = areaEl(p.id);
      a.classList.toggle('active', S.turn.active === p.id);
    }
    if (!mine) $('#me-area').innerHTML = '<p class="muted" style="margin:auto">You are not seated in this game.</p>';
    renderCenter();
    renderHandAndPiles(mine);
    renderLog($('#log'));
  }

  const areaEl = (pid) => $(`.player-area[data-pid="${pid}"]`);

  function ensureArea(p) {
    if (areaEl(p.id)) return;
    const area = document.createElement('div');
    area.className = 'player-area';
    area.dataset.pid = p.id;
    area.innerHTML = `<div class="ppanel"></div>
      <div class="bf" data-pid="${p.id}">
        <div class="bf-table" data-drop="bf" data-player="${p.id}">
          <div class="layer"></div>
        </div>
        <div class="bf-owner"></div>
        <div class="bf-controls">
          <button class="btn tiny" data-zoom="out" title="Zoom out">−</button>
          <button class="btn tiny" data-zoom="fit" title="Fit whole battlefield">fit</button>
          <button class="btn tiny" data-zoom="in" title="Zoom in">+</button>
        </div>
      </div>`;
    $('#park').appendChild(area);
    const table = $('.bf-table', area);
    table.style.width = `${S.table.w}px`;
    table.style.height = `${S.table.h}px`;
    setupBattlefield($('.bf', area), p.id);
  }

  function fillArea(p, oppCount) {
    const area = areaEl(p.id);
    const isMe = p.id === S.you;
    $('.ppanel', area).innerHTML = panelHTML(p, isMe, { compact: area.classList.contains('in-grid'), oppCount });
    area.classList.toggle('is-out', !!p.out);
    $('.bf-owner', area).textContent = isMe ? 'Your battlefield' : `${p.name}'s battlefield`;
    $('.bf', area).style.setProperty('--felt', p.bfColor || '');
    $('.bf', area).classList.toggle('custom-felt', !!p.bfColor);
    renderBattlefieldCards($('.layer', area), p);
  }

  /** Battlefield cards for one pane, with attachments tucked behind their host. */
  function paneLayout(p) {
    const onBf = new Set();
    for (const pl of S.players) for (const id of pl.zones.battlefield) onBf.add(id);
    const hostOf = (id) => {
      const c = S.cards[id];
      return c && c.attachedTo && onBf.has(c.attachedTo) ? c.attachedTo : null;
    };
    const attached = {};
    for (const pl of S.players)
      for (const id of pl.zones.battlefield) {
        const h = hostOf(id);
        if (h) (attached[h] = attached[h] || []).push(id);
      }
    const ids = [];
    const pos = {};
    for (const id of p.zones.battlefield) {
      if (hostOf(id)) continue;
      const host = S.cards[id];
      (attached[id] || []).forEach((aid, k) => {
        ids.push(aid);
        pos[aid] = { x: clamp(host.x + 18 * (k + 1), 0, S.table.w - 100), y: clamp(host.y - 28 * (k + 1), 0, S.table.h - 140) };
      });
      ids.push(id);
    }
    return { ids, pos };
  }

  function renderBattlefieldCards(layer, p) {
    const { ids, pos } = paneLayout(p);
    const dice = Object.values(S.dice || {}).filter((d) => d.owner === p.id);
    const zones = p.zonePos ? E.BF_ZONES.map((z) => `zone:${z}`) : [];
    reconcile(layer, zones.concat(ids, dice.map((d) => `die:${d.id}`)), (id, el) =>
      id.startsWith('zone:') ? zoneEl(p, id.slice(5), el) : id.startsWith('die:') ? dieEl(S.dice[id.slice(4)], el, p.id) : cardEl(S.cards[id], el, 'bf', pos[id]),
    );
  }

  let zoneMove = null; // { el, zone, sx, sy, timer, active, start, cur, z }
  let zoneClickBlock = false;
  const ZONE_LABEL = { library: 'Library', graveyard: 'Graveyard', exile: 'Exile' };
  /** Library / graveyard / exile sitting on a player's battlefield. Hold, then drag, to move your own. */
  function zoneEl(p, zone, el) {
    if (!el || !el.classList.contains('bfzone')) {
      el = document.createElement('div');
      el.className = 'bfzone';
    }
    const isMe = p.id === S.you;
    const pos = (zoneMove && zoneMove.active && zoneMove.zone === zone && isMe) ? zoneMove.cur : p.zonePos[zone];
    el.style.left = `${pos.x}px`;
    el.style.top = `${pos.y}px`;
    el.classList.toggle('mine', isMe);
    el.dataset.zone = zone;
    const count = zone === 'library' ? p.libraryCount : p.zones[zone].length;
    let inner = '';
    if (zone === 'library') {
      const top = p.revealTop && p.topCard && S.cards[p.topCard];
      if (count) inner = top ? cardHTML(top, isMe ? 'libtop' : 'ozone') : backHTML(p.id);
    } else {
      const arr = p.zones[zone];
      const top = arr.length ? S.cards[arr[arr.length - 1]] : null;
      if (top) inner = cardHTML(top, isMe ? 'pile' : 'ozone');
    }
    // other players' top cards are just pictures: clicking opens the zone
    if (!isMe) inner = inner.replace(/ data-id="/g, ' data-zid="');
    const attrs = isMe
      ? `data-drop="zone" data-zone-target="${zone}" data-pile="${zone}"`
      : `data-act="zone" data-pid="${esc(p.id)}" data-zone="${zone}"`;
    const html = `<div class="slot ${count ? '' : 'empty'}" ${attrs} ${zone === 'library' ? `data-lib="${esc(p.id)}"` : ''}>${inner || `<span class="zempty">${ZONE_LABEL[zone]}</span>`}</div>
      <div class="zlbl">${ZONE_LABEL[zone]} <b>${count}</b></div>`;
    if (el._html !== html) {
      el.innerHTML = html;
      el._html = html;
    }
    return el;
  }

  function counterLabel(name, n) {
    if (name === '+1/+1') return `+${n}/+${n}`;
    if (name === '-1/-1') return `-${n}/-${n}`;
    return `${name} ${n}`;
  }

  function panelHTML(p, isMe, { compact = false, oppCount = 1 } = {}) {
    const rows = [];
    const sel = mode && mode.kind === 'proliferate' && mode.players.has(p.id) ? 'selected' : '';
    rows.push(`<div class="pname ${sel}" data-act="pick-player" data-pid="${p.id}"><span class="dot" style="background:${esc(p.color)}"></span><span class="nm">${esc(p.name)}${isMe ? ' (you)' : ''}</span>
      <span class="online ${p.connected ? 'on' : ''}" title="${p.connected ? 'online' : 'offline'}">${p.connected ? '●' : '○'}</span></div>`);
    if (!isMe && oppCount > 1 && !compact) {
      const seats = seatOrder().filter((id) => id !== S.you);
      const next = playerById(seats[(seats.indexOf(p.id) + 1) % seats.length]);
      rows.push(`<button class="btn small switch" data-act="switch-opp">⇄ Switch to ${esc(next ? next.name : '')}</button>`);
    }
    if (p.out) rows.push('<div class="out-tag">Out of the game</div>');
    rows.push(`<div class="life" title="Click ± to change life (Shift = 5). Click the number for the life slider.">
      <button class="btn" data-act="life" data-pid="${p.id}" data-d="-1">−</button>
      <span class="val" data-act="setlife" data-pid="${p.id}">${p.life}</span>
      <button class="btn" data-act="life" data-pid="${p.id}" data-d="1">+</button></div>`);
    const cmdCards = p.zones.command.map((id) => S.cards[id]).filter(Boolean);
    if (S.format === 'commander' || cmdCards.length) {
      // the command zone: a little tab under the life total. Drag your commander out to cast it.
      const cards = cmdCards.map((c) => (isMe ? cardHTML(c, 'cmd') : cardHTML(c, 'ozone').replace(' data-id="', ' data-zid="'))).join('');
      const attrs = isMe ? 'data-drop="zone" data-zone-target="command" data-pile="command"' : `data-act="zone" data-pid="${esc(p.id)}" data-zone="command"`;
      rows.push(`<div class="cmdtab ${isMe ? 'mine' : ''} ${compact ? 'compact' : ''}" title="Command zone${isMe ? ': drag your commander onto the battlefield or the stack' : ''}">
        <div class="cmd-slot ${cards ? '' : 'empty'}" ${attrs}>${cards || '<span class="zempty">Command zone</span>'}</div></div>`);
    }
    if (!compact && p.deckName) rows.push(`<div class="deckname" title="${esc(p.deckName)}">${esc(p.deckName)}</div>`);
    for (const [k, v] of Object.entries(p.counters || {}))
      rows.push(`<div class="kv"><span class="k">${esc(k)}</span><span class="v">${v}</span>
        <button class="btn tiny" data-act="pc" data-pid="${p.id}" data-name="${esc(k)}" data-d="-1">−</button>
        <button class="btn tiny" data-act="pc" data-pid="${p.id}" data-name="${esc(k)}" data-d="1">+</button></div>`);
    if (!compact) rows.push(`<button class="btn small" data-act="pc-add" data-pid="${p.id}">+ player counter</button>`);
    if (!isMe && p.deckName && window.MTGDecks) rows.push(`<button class="btn small" data-act="copydeck" data-pid="${p.id}" title="Save their deck (cards, art, effects, sleeves) to your decks">Save a copy of this deck</button>`);
    if (isMe && !compact && S.turn.active) rows.push(`<button class="btn small ${p.out ? '' : 'out-btn'}" data-act="out">${p.out ? 'Back in the game' : "I'm out"}</button>`);

    if (S.format === 'commander' && !compact) {
      const sources = new Map();
      for (const c of Object.values(S.cards)) if (c.isCommander && c.owner !== p.id && !c.isToken) sources.set(c.id, c);
      for (const id of Object.keys(p.cmdDamage || {})) if (S.cards[id]) sources.set(id, S.cards[id]);
      if (sources.size) {
        rows.push('<div class="sect-title">Commander damage taken</div>');
        for (const c of sources.values()) {
          const v = (p.cmdDamage || {})[c.id] || 0;
          const owner = playerById(c.owner);
          rows.push(`<div class="kv" title="${esc(c.name)}"><span class="k">${esc(owner ? owner.name : '?')} · ${esc(c.name)}</span><span class="v" style="${v >= 21 ? 'color:var(--bad)' : ''}">${v}</span>
            <button class="btn tiny" data-act="cmd" data-pid="${p.id}" data-src="${c.id}" data-d="-1">−</button>
            <button class="btn tiny" data-act="cmd" data-pid="${p.id}" data-src="${c.id}" data-d="1">+</button></div>`);
        }
      }
    }

    if (!isMe || compact) {
      const z = p.zones;
      const zb = (zone, label, count) =>
        `<button class="zbtn" data-act="zone" data-pid="${p.id}" data-zone="${zone}" data-drop="zone" data-zone-target="${zone}" ${zone === 'library' ? `data-lib="${p.id}"` : ''}>${label} <b>${count}</b></button>`;
      rows.push(`<div class="zones">${zb('hand', 'Hand', p.handCount)}${zb('library', 'Library', p.libraryCount)}${zb('graveyard', 'Grave', z.graveyard.length)}${zb(
        'exile',
        'Exile',
        z.exile.length,
      )}</div>`);
      const flags = [];
      if (p.handRevealed) flags.push('hand revealed');
      if (p.revealTop) flags.push('top of library revealed');
      if (flags.length) rows.push(`<div class="muted small">${flags.join(' · ')}</div>`);
    } else {
      rows.push(`<div class="muted small">Hand ${p.handCount} · Library ${p.libraryCount}${p.handRevealed ? ' · hand revealed' : ''}</div>`);
    }
    return rows.join('');
  }

  function renderCenter() {
    const active = playerById(S.turn.active);
    const mineTurn = S.turn.active === S.you;
    $('#turn-label').innerHTML = active
      ? `Turn ${turnLabel()} · ${mineTurn ? '<span style="color:var(--accent)">Your turn</span>' : `${esc(active.name)}'s turn`}`
      : '<span class="muted">Load decks, then Start game</span>';
    const waiting = S.players.filter((p) => !p.deckName).map((p) => p.name);
    const startBtn = $('#btn-start');
    startBtn.disabled = !(S.setup && S.setup.stage !== 'done') && waiting.length > 0;
    startBtn.title = startBtn.disabled ? `Waiting for ${waiting.join(' and ')} to choose a deck` : '';
    $('#btn-pass').disabled = !active;
    $('#phases').innerHTML = S.phases.map((ph, i) => `<span class="phase ${i === S.turn.phase ? 'on' : ''}" data-act="phase" data-i="${i}">${esc(ph)}</span>`).join('');
    $('#btn-pass').textContent = !active || mineTurn ? 'Pass turn ▶' : `End ${active.name}'s turn ▶`;
    reconcile($('#stack'), S.stack, (id, el) => cardEl(S.cards[id], el, 'stack'));
  }

  /** "2.1" = round 2, first player in turn order. */
  const turnLabel = () => (S && S.turn.round ? `${S.turn.round}.${S.turn.seat || 1}` : S ? String(S.turn.number) : '');
  let clockOffset = 0; // host clock minus ours
  function turnElapsed() {
    if (!S || !S.turn.startedAt || !S.turn.active || (S.setup && S.setup.stage !== 'done')) return '';
    const s = Math.max(0, Math.floor((Date.now() + clockOffset - S.turn.startedAt) / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const pad = (n) => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
  }
  function tickTimers() {
    const t = turnElapsed();
    for (const el of $$('.turn-timer, #p-timer')) el.textContent = t;
  }
  setInterval(tickTimers, 1000);

  function renderHandAndPiles(mine) {
    const hand = $('#hand');
    const ids = (mine && mine.zones.hand) || [];
    reconcile(hand, ids, (id, el) => cardEl(S.cards[id], el, 'hand'));
    const n = ids.length;
    const avail = hand.clientWidth - 24;
    const ov = n > 1 ? clamp((avail - 110) / (n - 1) - 110, -92, -4) : 0;
    hand.style.setProperty('--ov', `${Math.round(ov)}px`);

    if (!mine || mine.zonePos) {
      // library / graveyard / exile now live on the battlefield, the command zone under your life
      $('#piles').innerHTML = '';
      $('#piles').hidden = true;
      return;
    }
    $('#piles').hidden = false;
    const z = mine.zones;
    const top = (arr) => (arr.length ? S.cards[arr[arr.length - 1]] : null);
    const pile = (zone, label, count, inner, extra = '') =>
      `<div class="pile ${extra}"><div class="slot" data-drop="zone" data-zone-target="${zone}" data-pile="${zone}">${inner || label}</div>
        <div class="lbl">${label} <b>${count}</b></div></div>`;
    const libTop = mine.revealTop && mine.topCard && S.cards[mine.topCard];
    const libInner = mine.libraryCount ? (libTop ? cardHTML(libTop, 'libtop') : backHTML(mine.id)) : '';
    const gy = top(z.graveyard);
    const ex = top(z.exile);
    const cmd = z.command.map((id) => S.cards[id]).filter(Boolean);
    let html = pile('library', 'Library', mine.libraryCount, libInner).replace('data-pile="library"', `data-pile="library" data-lib="${mine.id}"`);
    html += pile('graveyard', 'Graveyard', z.graveyard.length, gy ? cardHTML(gy, 'pile') : '');
    html += pile('exile', 'Exile', z.exile.length, ex ? cardHTML(ex, 'pile') : '');
    if (S.format === 'commander' || cmd.length) html += pile('command', 'Command', cmd.length, cmd.length ? cardHTML(cmd[0], 'pile') : '', 'cmd');
    $('#piles').innerHTML = html;
  }

  function reactionsHTML(e) {
    const r = e.reactions || {};
    const chips = Object.entries(r)
      .filter(([, ids]) => ids.length)
      .map(([emo, ids]) => {
        const names = ids.map((id) => (id === S.you ? 'You' : (playerById(id) || {}).name || '?')).join(', ');
        return `<button class="rx-chip ${ids.includes(S.you) ? 'mine' : ''}" data-rx="${emo}" data-log="${e.id}" title="${esc(names)}">${emo}<b>${ids.length}</b></button>`;
      })
      .join('');
    return chips;
  }
  const rxAddHTML = (e) => (e.kind === 'time' ? '' : `<button class="rx-add" data-rxpick="${e.id}" title="React">☺︎</button>`);

  function gifHTML(ref) {
    const src = ref.startsWith('gif:') ? imgStore[ref] : ref;
    return src ? `<img class="chat-gif" src="${esc(src)}" alt="GIF" loading="lazy">` : '<span class="muted small">(a GIF from an earlier session)</span>';
  }

  /* --------------------------------------------- pictures and GIFs */

  const readAsDataURL = (file) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('Could not read that file.'));
      r.readAsDataURL(file);
    });

  /** Shrink a picture to card size (cropped to fit) so it's quick to send. */
  async function fileToCardImage(file) {
    if (!file || !/^image\//.test(file.type)) throw new Error('Pick a picture file.');
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error("Couldn't open that picture."));
        i.src = url;
      });
      const W = 250;
      const H = 350;
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      const ctx = cv.getContext('2d');
      const sc = Math.max(W / img.width, H / img.height);
      const w = img.width * sc;
      const h = img.height * sc;
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, W, H);
      ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
      return cv.toDataURL('image/jpeg', 0.82);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function pickFile(accept = 'image/*') {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = accept;
      inp.onchange = () => resolve(inp.files && inp.files[0]);
      inp.click();
    });
  }

  async function uploadTokenPicture(c) {
    const file = await pickFile();
    if (!file) return;
    try {
      const data = await fileToCardImage(file);
      act({ type: 'setTokenImage', cardId: c.id, upload: data });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const GIF_SITES = /^https:\/\/(media\d*\.giphy\.com|i\.giphy\.com|media\.tenor\.com|c\.tenor\.com|i\.imgur\.com)\//i;
  /** Send a GIF (file, or a link dragged from Giphy / Tenor / Imgur) to the chat. */
  async function sendGif({ file, url }) {
    if (file) {
      if (!/^image\//.test(file.type)) return toast('Only pictures and GIFs can go in the chat.', 'error');
      if (file.size > 2 * 1024 * 1024) return toast('That GIF is over 2 MB. Try a smaller one.', 'error');
      const data = await readAsDataURL(file);
      return act({ type: 'chat', text: '', gifData: data });
    }
    if (url && GIF_SITES.test(url)) return act({ type: 'chat', text: '', gif: url });
    if (url) toast('GIFs dragged from websites need to come from Giphy, Tenor or Imgur. Or save the GIF and drag the file in.', 'error');
  }
  function gifFromDataTransfer(dt) {
    const file = [...(dt.files || [])].find((f) => /^image\//.test(f.type));
    if (file) return { file };
    const html = dt.getData('text/html') || '';
    const m = /<img[^>]+src=["']([^"']+)["']/i.exec(html);
    const url = (m && m[1]) || (dt.getData('text/uri-list') || '').split('\n').find((l) => l && !l.startsWith('#')) || dt.getData('text/plain');
    return url ? { url: url.trim() } : null;
  }
  /** Drag a GIF onto the log / chat, or paste one into the chat box. */
  function enableGifDrop(el) {
    if (!el || el.dataset.gifdrop) return;
    el.dataset.gifdrop = '1';
    el.addEventListener('dragover', (e) => {
      if (![...e.dataTransfer.types].some((t) => t === 'Files' || t === 'text/uri-list' || t === 'text/html')) return;
      e.preventDefault();
      el.classList.add('gif-over');
    });
    el.addEventListener('dragleave', () => el.classList.remove('gif-over'));
    el.addEventListener('drop', (e) => {
      el.classList.remove('gif-over');
      const g = gifFromDataTransfer(e.dataTransfer);
      if (!g) return;
      e.preventDefault();
      sendGif(g);
    });
    el.addEventListener('paste', (e) => {
      const file = [...((e.clipboardData && e.clipboardData.files) || [])].find((f) => /^image\//.test(f.type));
      if (!file) return;
      e.preventDefault();
      sendGif({ file });
    });
  }

  function renderLog(log) {
    if (!log) return;
    const entries = S.log || [];
    const firstId = entries.length ? entries[0].id : 0;
    let last = Number(log.dataset.last || 0);
    if (!entries.length || firstId > last + 1 || entries[entries.length - 1].id < last) {
      log.innerHTML = '';
      last = 0;
    }
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    const now = Date.now() + clockOffset;
    for (const e of entries) {
      if (e.id > last && e.showAt && e.showAt > now) {
        // a roll: wait until its animation has finished (later lines wait too, to keep the order)
        clearTimeout(log._wait);
        log._wait = setTimeout(() => renderLog(log), Math.min(8000, e.showAt - now + 30));
        break;
      }
      const sig = JSON.stringify(e.reactions || {});
      if (e.id <= last) {
        // reactions can change on lines already shown
        const row = log.querySelector(`.e[data-log="${e.id}"]`);
        if (row && row.dataset.rxsig !== sig) {
          row.dataset.rxsig = sig;
          row.querySelector('.rx').innerHTML = reactionsHTML(e);
        }
        continue;
      }
      const d = document.createElement('div');
      d.className = `e ${e.kind ? `k-${e.kind}` : ''} ${e.head ? 'k-head' : ''}`;
      d.dataset.log = e.id;
      d.dataset.rxsig = sig;
      const time = new Date(e.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      d.innerHTML =
        rxAddHTML(e) +
        (e.kind === 'chat'
          ? `<span class="t">${time}</span><b style="color:${esc(e.color)}">${esc(e.who)}:</b> ${esc(e.text)}${e.gif ? gifHTML(e.gif) : ''}`
          : `<span class="t">${time}</span>${esc(e.text)}`) + `<div class="rx">${reactionsHTML(e)}</div>`;
      log.appendChild(d);
      last = e.id;
    }
    log.dataset.last = String(last);
    if (nearBottom) log.scrollTop = log.scrollHeight;
  }

  /** Reactions: tap a chip to add/remove yours, ☺︎+ to pick one. */
  document.addEventListener('click', (e) => {
    const chip = e.target.closest('.rx-chip[data-rx]');
    if (chip) return act({ type: 'react', logId: Number(chip.dataset.log), emoji: chip.dataset.rx });
    const add = e.target.closest('[data-rxpick]');
    const old = $('#rx-pick');
    if (old && !e.target.closest('#rx-pick')) old.remove();
    if (!add) return;
    const box = document.createElement('div');
    box.id = 'rx-pick';
    box.className = 'rx-pick';
    box.innerHTML = E.REACTIONS.map((emo) => `<button data-rxgo="${emo}">${emo}</button>`).join('');
    document.body.appendChild(box);
    const r = add.getBoundingClientRect();
    const w = box.getBoundingClientRect().width;
    box.style.left = `${clamp(r.left - w / 2, 6, innerWidth - w - 6)}px`;
    box.style.top = `${Math.max(6, r.top - 50)}px`;
    box.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-rxgo]');
      if (b) act({ type: 'react', logId: Number(add.dataset.rxpick), emoji: b.dataset.rxgo });
      box.remove();
    });
  });

  /* -------------------------------------------------------------- cards */

  function faceBadges(c) {
    const out = [];
    const net = ((c.counters || {})['+1/+1'] || 0) - ((c.counters || {})['-1/-1'] || 0);
    if (net) out.push(`<span class="cb ctr ${net < 0 ? 'neg' : ''}"><i class="dot"></i>${sign(net)}/${sign(net)}</span>`);
    if ((c.counters || {}).charge) out.push(`<span class="cb chg">${BOLT}${c.counters.charge}</span>`);
    const fx = c.stats && c.stats.fx;
    if (fx && (fx.p || fx.t)) out.push(`<span class="cb fx">${SPARK}${sign(fx.p)}/${sign(fx.t)}</span>`);
    for (const [k, v] of Object.entries(c.counters || {}))
      if (!['+1/+1', '-1/-1', 'charge', 'loyalty'].includes(k)) out.push(`<span class="cb misc">${esc(k)} ${v}</span>`);
    let html = out.length ? `<div class="cbadges">${out.join('')}</div>` : '';
    const isPw = /\bPlaneswalker\b/.test((c.flipped && c.backTypeLine) || c.typeLine || '');
    const loyal = (c.counters || {}).loyalty;
    if (loyal != null || (isPw && c.loyalty)) html += `<div class="loyal">${loyal != null ? loyal : esc(c.loyalty)}</div>`;
    return html;
  }

  /** The back of a card, in its owner's sleeves if they have some. */
  function backHTML(ownerId, mark = '✦') {
    const p = ownerId && S ? playerById(ownerId) : null;
    const sl = p && p.sleeve;
    if (!sl || (!sl.backColor && !sl.backImg)) return `<div class="back">${mark}</div>`;
    const style = sl.backImg ? `background:#111 url('${esc(sl.backImg)}') center/cover` : `background:${esc(sl.backColor)}`;
    return `<div class="back sleeved" style="${style}"></div>`;
  }
  /** Inner sleeve: a thin coloured border around the card (standard 66×91 mm sleeve on a 63×88 mm card). */
  function sleeveRing(c) {
    const p = c && c.owner && S ? playerById(c.owner) : null;
    return p && p.sleeve && p.sleeve.inner ? `<div class="sleeve-ring" style="--si:${esc(p.sleeve.inner)}"></div>` : '';
  }

  function cardInner(c) {
    if (!c) return '<div class="back">?</div>';
    if (c.hidden) return `${backHTML(c.owner)}${faceBadges(c)}`;
    const src = c.flipped && c.backImg ? c.backImg : c.img;
    const shownName = c.flipped && c.backName ? c.backName : c.name;
    let html = sleeveRing(c) + (src
      ? `<img src="${esc(src)}" alt="${esc(shownName)}" draggable="false" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'fallback',textContent:this.alt}))" ${c.faceDown ? 'style="opacity:.45;filter:grayscale(1)"' : ''}>`
      : `<div class="fallback">${esc(shownName)}<span class="tl">${esc(c.manaCost || '')}</span><span class="tl">${esc(c.typeLine || '')}</span>${c.pt ? `<span class="tl">${esc(c.pt)}</span>` : ''}</div>`);
    const tags = [];
    if (c.faceDown) tags.push('<span class="tag">face-down</span>');
    if (c.isToken) tags.push('<span class="tag token">token</span>');
    if (c.isCommander && c.zone === 'command' && c.castCount) tags.push(`<span class="tag tax">tax +${c.castCount * 2}</span>`);
    if (tags.length) html += `<div class="tags">${tags.join('')}</div>`;
    if (c.zone === 'battlefield') html += faceBadges(c);
    if (c.note) html += `<div class="note">${esc(c.note)}</div>`;
    return html;
  }

  const PILE_LABEL = { able: 'Able', tapped: 'Tapped', sick: "Can't tap" };
  /** A token pile: count, the three groups, and start-of-turn questions. */
  function pileHTML(c) {
    if (!c.pile) return '';
    const total = c.pile.able + c.pile.tapped + c.pile.sick;
    const segs = ['able', 'tapped', 'sick']
      .map((k) => `<button class="pseg ${k} ${c.pile[k] ? '' : 'zero'}" data-pseg="${k}" data-card="${c.id}" title="${PILE_LABEL[k]}: ${c.pile[k]}">${c.pile[k]}</button>`)
      .join('');
    let ask = '';
    const pp = c.pilePrompt;
    if (pp && c.zp === (S && S.you)) {
      const q = pp.tapped && c.pile.tapped ? 'tapped' : pp.sick && c.pile.sick ? 'sick' : null;
      if (q)
        ask = `<div class="pask"><span>${q === 'tapped' ? `Untap ${c.pile.tapped}?` : `${c.pile.sick} can tap now?`}</span>
          <button data-pp="${q}" data-card="${c.id}" data-yes="1">Yes</button><button data-pp="${q}" data-card="${c.id}" data-yes="">No</button></div>`;
    }
    return `<div class="pcount">×${total}</div><div class="psegs">${segs}</div>${ask}`;
  }

  function cardHTML(c, ctx) {
    return `<div class="card" data-id="${esc(c.id)}" data-ctx="${ctx}">${cardInner(c)}</div>`;
  }

  /** Create or update a card element (keeps the same element so images don't reload). */
  function cardEl(c, el, ctx, posOverride) {
    if (!el || !el.classList.contains('card')) {
      el = document.createElement('div');
      el.className = 'card';
    }
    if (!c) return el;
    el.dataset.id = c.id;
    el.dataset.ctx = ctx;
    if (ctx === 'bf') {
      const pos = posOverride || c;
      el.style.left = `${pos.x}px`;
      el.style.top = `${pos.y}px`;
      el.classList.toggle('attached', !!posOverride);
    }
    el.classList.toggle('tapped', ctx === 'bf' && !!c.tapped);
    el.classList.toggle('selected', !!(mode && mode.kind === 'proliferate' && mode.cards.has(c.id)));
    const ci = S && S.combat ? combatInfo() : null;
    el.classList.toggle('attacking', ctx === 'bf' && !!ci && ci.attacking.has(c.id));
    el.classList.toggle('blocking', ctx === 'bf' && !!ci && ci.blocking.has(c.id));
    const hl = (c.hl || []).map((id) => (playerById(id) || {}).color).filter(Boolean);
    el.classList.toggle('hl', hl.length > 0);
    if (hl.length) {
      // one colour = a full ring; more players split it into halves / quarters
      const step = 100 / hl.length;
      el.style.setProperty('--hlbg', hl.length === 1 ? hl[0] : `conic-gradient(${hl.map((col, i) => `${col} ${i * step}% ${(i + 1) * step}%`).join(', ')})`);
    } else el.style.removeProperty('--hlbg');
    el.classList.toggle('is-pile', !!c.pile);
    const inner = cardInner(c) + (c.pile && ctx !== 'avail' ? pileHTML(c) : '');
    if (el._sig !== inner) {
      el.innerHTML = inner;
      el._sig = inner;
    }
    return el;
  }

  /** Keep a container's children in the same order as ids, reusing elements. */
  function reconcile(container, ids, build) {
    const existing = new Map();
    for (const el of [...container.children]) if (el.dataset.key) existing.set(el.dataset.key, el);
    let prev = null;
    for (const id of ids) {
      let el = existing.get(id);
      existing.delete(id);
      el = build(id, el);
      el.dataset.key = id;
      const want = prev ? prev.nextSibling : container.firstChild;
      if (want !== el) container.insertBefore(el, want);
      prev = el;
    }
    for (const el of existing.values()) el.remove();
  }

  /* ---------------------------------------------------------- summaries */

  /** The detailed info shown beside a hovered (or tapped) card. */
  function summaryHTML(c) {
    if (!c || c.hidden) return '';
    const rows = [`<b class="sn">${esc(c.flipped && c.backName ? c.backName : c.name)}</b>`];
    const tl = c.flipped && c.backTypeLine ? c.backTypeLine : c.typeLine;
    if (tl) rows.push(`<div class="muted">${esc(tl)}${c.manaCost && !c.flipped ? ` · ${esc(c.manaCost)}` : ''}</div>`);
    const st = c.stats;
    if (st && st.total) {
      rows.push(`<div class="pt-total">${esc(st.total)}${st.parts.length ? ` <span class="muted">(printed ${esc(st.base)})</span>` : ''}</div>`);
      for (const part of st.parts) rows.push(`<div class="small">${sign(part.p)}/${sign(part.t)} <span class="muted">${esc(part.src === c.name ? 'its own effect' : part.src)}</span></div>`);
    }
    const ctr = Object.entries(c.counters || {});
    if (ctr.length) rows.push(`<div class="sect-title">Counters</div>${ctr.map(([k, v]) => `<div class="small">${esc(counterLabel(k, v))}${k === '+1/+1' || k === '-1/-1' ? '' : ''}</div>`).join('')}`);
    // keywords from OTHER cards (its own ones are listed under "This card's effects")
    const ownName = c.name;
    const given = st && st.keywords ? st.keywords.filter((k) => k.src !== ownName) : [];
    if (given.length) rows.push(`<div class="sect-title">Has</div>${given.map((k) => `<div class="small"><b>${esc(k.keyword)}</b> <span class="muted">from ${esc(k.src)}</span></div>`).join('')}`);
    if (st && st.reminders && st.reminders.length) rows.push(`<div class="sect-title">Remember</div>${st.reminders.map((r) => `<div class="small">⚑ ${esc(r)}</div>`).join('')}`);
    if (c.attachedTo && S.cards[c.attachedTo]) rows.push(`<div class="small">Attached to <b>${esc(S.cards[c.attachedTo].name)}</b></div>`);
    const att = Object.values(S.cards).filter((x) => x.attachedTo === c.id);
    if (att.length) rows.push(`<div class="small">Attached: ${att.map((x) => `<b>${esc(x.name)}</b>`).join(', ')}</div>`);
    if ((c.effects || []).length)
      rows.push(`<div class="sect-title">This card's effects</div>${c.effects.map((e) => `<div class="small ${e.on ? '' : 'muted'}">${esc(E.describeEffect(e))}${e.on ? '' : ' (off)'}</div>`).join('')}`);
    if (c.isCommander && c.castCount) rows.push(`<div class="small">Commander tax: <b>+${c.castCount * 2}</b></div>`);
    if (c.note) rows.push(`<div class="small">Note: ${esc(c.note)}</div>`);
    return rows.join('');
  }

  /* -------------------------------------------------------- battlefield */

  const DEFAULT_Z = 1.15; // cards about 115px wide on a computer
  const FIT_PAD = 60; // screen pixels of breathing room when fitting

  function setupBattlefield(bf, pid) {
    views[pid] = views[pid] || { x: 0, y: 0, z: DEFAULT_Z, auto: true };
    const ro = new ResizeObserver(() => {
      if (views[pid].auto) fitView(pid, true);
    });
    ro.observe(bf);
    bf.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        zoomAt(pid, Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
      },
      { passive: false },
    );
    bf.querySelector('.bf-controls').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const r = bf.getBoundingClientRect();
      if (b.dataset.zoom === 'fit') fitView(pid);
      else zoomAt(pid, b.dataset.zoom === 'in' ? 1.25 : 0.8, r.left + r.width / 2, r.top + r.height / 2);
    });
  }

  const bfEls = (pid) => $$(`.bf[data-pid="${pid}"]`).filter((b) => b.offsetParent !== null);

  function applyView(pid) {
    const v = views[pid];
    for (const bf of $$(`.bf[data-pid="${pid}"]`)) bf.querySelector('.bf-table').style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
  }

  /** Bounding box of everything on a player's battlefield (table units), or null. */
  function cardsBox(pid) {
    const p = playerById(pid);
    if (!p) return null;
    const items = p.zones.battlefield.map((id) => S.cards[id]).filter(Boolean).map((c) => ({ x: c.x, y: c.y, w: 100, h: 140 }));
    for (const d of Object.values(S.dice || {})) if (d.owner === pid) items.push({ x: d.x, y: d.y, w: 70, h: 70 });
    if (p.zonePos) {
      if (!items.length) items.push({ x: S.table.w / 2 - 50, y: S.table.h / 2 - 70, w: 100, h: 140 }); // keep the middle in view
      for (const z of E.BF_ZONES) items.push({ x: p.zonePos[z].x, y: p.zonePos[z].y, w: 100, h: 160 });
    }
    if (!items.length) return null;
    const x0 = Math.min(...items.map((i) => i.x));
    const y0 = Math.min(...items.map((i) => i.y));
    const x1 = Math.max(...items.map((i) => i.x + i.w));
    const y1 = Math.max(...items.map((i) => i.y + i.h));
    return { x0, y0, x1, y1 };
  }

  /**
   * Fit every card on that battlefield on screen with a border around it.
   * soft = the automatic view: never zooms in past the default card size.
   */
  function fitView(pid, soft = false, rectOverride) {
    if (!S) return;
    const bf = bfEls(pid)[0];
    const r = rectOverride || (bf && bf.getBoundingClientRect());
    if (!r || !r.width || !r.height) return;
    const box = cardsBox(pid);
    let z = DEFAULT_Z * (U.phone ? 0.75 : 1);
    let cx = S.table.w / 2;
    let cy = S.table.h / 2;
    if (box) {
      const zw = (r.width - FIT_PAD * 2) / (box.x1 - box.x0);
      const zh = (r.height - FIT_PAD * 2) / (box.y1 - box.y0);
      // the automatic view keeps cards big (pan or press Fit to see everything); Fit shows it all
      z = soft ? clamp(Math.min(zw, zh), z * 0.8, z) : clamp(Math.min(zw, zh, z * 1.6), 0.12, 3);
      cx = (box.x0 + box.x1) / 2;
      cy = (box.y0 + box.y1) / 2;
    }
    views[pid] = { z, x: r.width / 2 - cx * z, y: r.height / 2 - cy * z, auto: true };
    applyView(pid);
    if (U.phone && window.MTGPhone) window.MTGPhone.applyView(pid);
  }

  /** The table point at the middle of what this player is looking at (used to place new cards). */
  function viewCenter(pid) {
    if (U.phone && window.MTGPhone) return window.MTGPhone.viewCenter(pid);
    const bf = bfEls(pid)[0];
    const v = views[pid];
    if (!bf || !v) return null;
    const r = bf.getBoundingClientRect();
    return { x: Math.round((r.width / 2 - v.x) / v.z), y: Math.round((r.height / 2 - v.y) / v.z) };
  }

  function zoomAt(pid, factor, cx, cy) {
    const bf = bfEls(pid)[0];
    const v = views[pid];
    if (!bf || !v) return;
    const r = bf.getBoundingClientRect();
    const px = cx - r.left;
    const py = cy - r.top;
    const nz = clamp(v.z * factor, 0.12, 3);
    v.x = px - ((px - v.x) * nz) / v.z;
    v.y = py - ((py - v.y) * nz) / v.z;
    v.z = nz;
    v.auto = false;
    applyView(pid);
  }

  /* =============================================================== dice */

  const diceSeen = {};
  const animating = new Set();

  const DEFAULT_FELT = '#1a2a24';
  const dieColor = (p) => (p && p.color) || '#d6a531';
  /** Black or white numbers, whichever reads better on the die colour. */
  function inkFor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#111';
    const n = parseInt(m[1], 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111' : '#fff';
  }
  function rngEl(d, el, pid) {
    if (!el || !el.classList.contains('rngchip')) {
      el = document.createElement('div');
      el.className = 'die rngchip';
      el.innerHTML = '<span class="rmin"></span><span class="dn"></span><span class="rmax"></span>';
    }
    el.dataset.die = d.id;
    el.dataset.pid = pid;
    el.classList.toggle('mine', d.owner === S.you);
    const col = dieColor(playerById(d.owner));
    el.style.setProperty('--dc', col);
    el.style.setProperty('--dn', inkFor(col));
    el.style.left = `${d.x}px`;
    el.style.top = `${d.y}px`;
    el.querySelector('.rmin').textContent = d.min;
    el.querySelector('.rmax').textContent = d.max;
    const num = el.querySelector('.dn');
    if (diceSeen[d.id] !== d.seq) {
      diceSeen[d.id] = d.seq;
      if (!firstState && !document.hidden) {
        // a quick rolling flicker before the result shows
        animating.add(`bf:${d.id}`);
        el.classList.add('rolling');
        const t0 = performance.now();
        const tick = () => {
          const t = performance.now() - t0;
          if (t < 1400) {
            num.textContent = String(d.min + Math.floor(Math.random() * (d.max - d.min + 1)));
            setTimeout(tick, 40 + t / 12);
          } else {
            num.textContent = String(d.value);
            el.classList.remove('rolling');
            el.classList.add('landed');
            setTimeout(() => el.classList.remove('landed'), 600);
            animating.delete(`bf:${d.id}`);
          }
        };
        tick();
        return el;
      }
    }
    if (!animating.has(`bf:${d.id}`)) num.textContent = String(d.value);
    return el;
  }

  function dieEl(d, el, pid) {
    if (d && d.kind === 'rng') return rngEl(d, el, pid);
    if (!el || !el.classList.contains('die') || el.classList.contains('rngchip')) {
      el = document.createElement('div');
      el.className = 'die';
      el.innerHTML = `${D20_SVG}<span class="dn"></span>`;
    }
    if (!d) return el;
    el.dataset.die = d.id;
    el.dataset.pid = pid;
    el.classList.toggle('mine', d.owner === S.you);
    el.style.setProperty('--dc', dieColor(playerById(d.owner)));
    el.style.setProperty('--dn', inkFor(dieColor(playerById(d.owner))));
    if (d.seq && diceSeen[d.id] !== d.seq) {
      diceSeen[d.id] = d.seq;
      if (!firstState) {
        animateDie(el, E.simulateDie(d.sx, d.sy, d.vx, d.vy, d.rw || S.table.w, d.rh || S.table.h, 70, d.rx || 0, d.ry || 0), d.value, `bf:${d.id}`);
        return el;
      }
    }
    if (!animating.has(`bf:${d.id}`)) {
      el.style.left = `${d.x}px`;
      el.style.top = `${d.y}px`;
      el.querySelector('.dn').textContent = d.value == null ? '?' : String(d.value);
      el.classList.toggle('rolled', d.value != null);
    }
    return el;
  }

  /** Play a die's tumble: positions from the shared simulation, numbers flicker until it stops. */
  function animateDie(el, frames, value, key) {
    if (document.hidden) {
      // tab not visible: just show where it landed
      const [x, y] = frames[frames.length - 1];
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.querySelector('.dn').textContent = String(value);
      el.classList.add('rolled');
      return;
    }
    animating.add(key);
    el.classList.add('rolling');
    el.classList.remove('rolled');
    const num = el.querySelector('.dn');
    const start = performance.now();
    let lastFlip = -1;
    const step = (now) => {
      const i = Math.max(0, Math.min(frames.length - 1, Math.floor(((now - start) / 1000) * 60)));
      const [x, y, rot] = frames[i];
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.style.transform = `rotate(${rot}deg)`;
      const remaining = frames.length - i;
      const every = remaining > 40 ? 3 : remaining > 15 ? 6 : 10;
      if (Math.floor(i / every) !== lastFlip) {
        lastFlip = Math.floor(i / every);
        num.textContent = String(1 + Math.floor(Math.random() * 20));
      }
      if (i < frames.length - 1) requestAnimationFrame(step);
      else {
        num.textContent = String(value);
        el.style.transform = '';
        el.classList.remove('rolling');
        el.classList.add('rolled', 'landed');
        setTimeout(() => el.classList.remove('landed'), 600);
        animating.delete(key);
      }
    };
    requestAnimationFrame(step);
  }

  /** Track a flick gesture on an element; calls done({vx, vy, moved, dx, dy}) in px/second. */
  function trackFlick(e, onMove, done) {
    const samples = [[performance.now(), e.clientX, e.clientY]];
    const sx = e.clientX;
    const sy = e.clientY;
    const move = (ev) => {
      samples.push([performance.now(), ev.clientX, ev.clientY]);
      if (samples.length > 12) samples.shift();
      if (onMove) onMove(ev.clientX - sx, ev.clientY - sy);
    };
    const up = (ev) => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      const now = performance.now();
      const recent = samples.filter((s) => now - s[0] < 110);
      const first = recent[0] || samples[0];
      const dt = Math.max(16, now - first[0]);
      const vx = ((ev.clientX - first[1]) / dt) * 1000;
      const vy = ((ev.clientY - first[2]) / dt) * 1000;
      done({ vx, vy, moved: Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8, dx: ev.clientX - sx, dy: ev.clientY - sy });
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  }

  function randomFlick() {
    const a = Math.random() * Math.PI * 2;
    const sp = 1400 + Math.random() * 1400;
    return { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp };
  }

  /** Pointer down on a battlefield die. */
  function onDieDown(e, el) {
    const d = S.dice[el.dataset.die];
    if (!d || d.owner !== S.you || animating.has(`bf:${d.id}`)) return;
    e.preventDefault();
    e.stopPropagation();
    const z = (views[el.dataset.pid] || { z: 1 }).z;
    const ox = d.x;
    const oy = d.y;
    trackFlick(
      e,
      (dx, dy) => {
        el.style.left = `${clamp(ox + dx / z, 0, S.table.w - 70)}px`;
        el.style.top = `${clamp(oy + dy / z, 0, S.table.h - 70)}px`;
      },
      ({ vx, vy, moved, dx, dy }) => {
        const x = clamp(ox + dx / z, 0, S.table.w - 70);
        const y = clamp(oy + dy / z, 0, S.table.h - 70);
        const speed = Math.hypot(vx, vy);
        if (!moved && d.value != null) return act({ type: 'removeDie', dieId: d.id });
        if (speed < 250) {
          if (!moved) {
            const f = randomFlick();
            return act({ type: 'rollDie', dieId: d.id, x, y, vx: f.vx / z / 2, vy: f.vy / z / 2 });
          }
          el.style.left = `${ox}px`;
          el.style.top = `${oy}px`;
          return toast('Flick the die (a quick swipe) to roll it.');
        }
        act({ type: 'rollDie', dieId: d.id, x, y, vx: vx / z, vy: vy / z });
      },
    );
  }

  /* ========================================== opening hands + turn order */

  let setupDismissedKey = null;
  const traySeen = {};

  function setupKey() {
    return S.setup ? `${S.setup.rollers.join()}|${JSON.stringify(S.setup.results)}` : null;
  }

  function renderSetup() {
    const box = $('#setup');
    const st = S.setup;
    if (!st || (st.stage === 'done' && setupDismissedKey === setupKey())) {
      box.hidden = true;
      box.innerHTML = '';
      box.dataset.stage = '';
      return;
    }
    box.hidden = false;
    if (st.stage === 'mulligan') {
      box.className = 'setup mull';
      const mine = st.rollers.includes(S.you);
      const kept = st.kept[S.you];
      box.dataset.stage = 'mulligan';
      box.innerHTML = `<div class="setup-card">
        <b>Opening hands</b>
        <div class="who">${st.rollers
          .map((id) => {
            const p = playerById(id);
            const m = st.mulls[id] || 0;
            return `<span class="${st.kept[id] ? 'ok' : ''}">${esc(p ? p.name : '?')}: ${st.kept[id] ? 'kept ✓' : 'deciding…'}${m ? ` (${m} mulligan${m === 1 ? '' : 's'})` : ''}</span>`;
          })
          .join('')}</div>
        ${mine && !kept ? '<div class="row gap"><button class="btn" data-setup="mulligan">Mulligan (shuffle &amp; draw 7)</button><button class="btn primary" data-setup="keep">Keep hand</button></div>' : mine ? '<div class="muted small">Waiting for everyone to keep…</div>' : ''}
      </div>`;
      return;
    }
    // roll / done: the dice tray
    box.className = 'setup tray-mode';
    if (box.dataset.stage !== 'tray') {
      box.dataset.stage = 'tray';
      box.innerHTML = `<div class="tray-wrap"><div class="tray-head"></div>
        <div class="tray-box"><div class="tray" style="width:${S.tray.w}px;height:${S.tray.h}px"></div></div>
        <div class="tray-foot"></div></div>`;
      fitTray();
    }
    const tray = $('.tray', box);
    st.rollers.forEach((id, idx) => {
      let el = tray.querySelector(`.die[data-roller="${id}"]`);
      const p = playerById(id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'die big';
        el.dataset.roller = id;
        el.innerHTML = `${D20_SVG}<span class="dn">?</span><span class="dname"></span>`;
        el.style.left = `${60 + idx * ((S.tray.w - 200) / Math.max(1, st.rollers.length - 1 || 1))}px`;
        el.style.top = `${S.tray.h - 110}px`;
        tray.appendChild(el);
      }
      el.style.setProperty('--dc', dieColor(p));
      el.style.setProperty('--dn', inkFor(dieColor(p)));
      el.querySelector('.dname').textContent = p ? (id === S.you ? 'You' : p.name) : '?';
      const anim = st.anims[id];
      const can = st.stage === 'roll' && st.eligible.includes(id);
      el.classList.toggle('mine', id === S.you && can);
      el.classList.toggle('waiting', can);
      if (anim && traySeen[id] !== anim.seq) {
        traySeen[id] = anim.seq;
        if (!firstState) animateDie(el, E.simulateDie(anim.sx, anim.sy, anim.vx, anim.vy, S.tray.w, S.tray.h), anim.value, `tray:${id}`);
        else {
          const last = E.simulateDie(anim.sx, anim.sy, anim.vx, anim.vy, S.tray.w, S.tray.h).pop();
          el.style.left = `${last[0]}px`;
          el.style.top = `${last[1]}px`;
          el.querySelector('.dn').textContent = String(anim.value);
          el.classList.add('rolled');
        }
      } else if (can && anim && !animating.has(`tray:${id}`)) {
        el.querySelector('.dn').textContent = '?';
        el.classList.remove('rolled');
      }
    });
    const head = $('.tray-head', box);
    const foot = $('.tray-foot', box);
    if (st.stage === 'roll') {
      const myTurn = st.eligible.includes(S.you);
      head.innerHTML = `<b>Roll for turn order${st.round > 1 ? ' (tie, roll again!)' : ''}</b><span class="muted">${myTurn ? 'Flick your die. Swipe it quickly in any direction.' : 'Waiting for the others to roll…'}</span>`;
      foot.innerHTML = '';
    } else {
      const names = S.order.map((id) => esc((playerById(id) || {}).name || '?'));
      head.innerHTML = `<b>${names[0]} goes first!</b><span class="muted">Turn order: ${names.join(' → ')}</span>`;
      if (!foot.innerHTML) foot.innerHTML = '<button class="btn primary" data-setup="close">Let\'s play</button>';
    }
  }

  function fitTray() {
    const box = $('#setup .tray-box');
    const tray = $('#setup .tray');
    if (!box || !tray || !S) return;
    const r = box.getBoundingClientRect();
    const z = Math.min(r.width / S.tray.w, r.height / S.tray.h);
    tray.style.transform = `scale(${z})`;
    tray.dataset.z = String(z);
    box.style.setProperty('--tz', z);
  }
  window.addEventListener('resize', fitTray);

  $('#setup').addEventListener('click', (e) => {
    const b = e.target.closest('[data-setup]');
    if (!b) return;
    if (b.dataset.setup === 'mulligan') act({ type: 'mulligan' });
    if (b.dataset.setup === 'keep') act({ type: 'keep' });
    if (b.dataset.setup === 'close') {
      setupDismissedKey = setupKey();
      renderSetup();
    }
  });

  $('#setup').addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.die.mine');
    if (!el || !S.setup || S.setup.stage !== 'roll') return;
    e.preventDefault();
    const tray = $('#setup .tray');
    const z = Number(tray.dataset.z || 1);
    const ox = parseFloat(el.style.left);
    const oy = parseFloat(el.style.top);
    trackFlick(
      e,
      (dx, dy) => {
        el.style.left = `${clamp(ox + dx / z, 0, S.tray.w - 70)}px`;
        el.style.top = `${clamp(oy + dy / z, 0, S.tray.h - 70)}px`;
      },
      ({ vx, vy, moved }) => {
        el.style.left = `${ox}px`;
        el.style.top = `${oy}px`;
        let f = { vx: vx / z, vy: vy / z };
        if (Math.hypot(vx, vy) < 250) {
          if (moved) return toast('Flick it! A quick swipe rolls the die.');
          f = randomFlick();
        }
        act({ type: 'rollInitiative', ...f });
      },
    );
  });

  /* ============================================================= combat */

  let combatDef = null; // which defending player's side of combat we're looking at

  function combatInfo() {
    const cb = S.combat;
    if (!cb) return null;
    const attacking = new Set(cb.attacks.map((a) => a.cardId));
    const blocking = new Set();
    for (const a of cb.attacks) for (const b of a.blockers) blocking.add(b);
    return { cb, attacking, blocking };
  }

  /** Defenders you can flip between in the combat box. */
  function combatDefenders() {
    const cb = S.combat;
    return seatOrder().filter((id) => id !== cb.attacker);
  }

  function currentCombatDef() {
    const cb = S.combat;
    const list = combatDefenders();
    if (!U.phone && cb.attacker === S.you && boardView !== 'grid' && list.includes(selectedOpp)) combatDef = selectedOpp;
    if (!list.includes(combatDef)) combatDef = list.includes(S.you) ? S.you : list[0];
    return combatDef;
  }

  function setCombatDef(id) {
    combatDef = id;
  }

  function switchCombatDef(dir) {
    const list = combatDefenders();
    const i = list.indexOf(currentCombatDef());
    combatDef = list[(i + dir + list.length) % list.length];
    if (S.combat.attacker === S.you) selectedOpp = combatDef;
    render();
  }

  /**
   * One attacker's column. Your own creatures are always nearest you:
   * attacking → blockers come from above; defending → the attacker comes from above.
   */
  function combatColumnHTML(at, cb) {
    const iAttack = cb.attacker === S.you;
    const iDefend = at.defender === S.you;
    const att = S.cards[at.cardId];
    const mods = at.mods
      .map((m, i) => `<button class="cb-mod" data-cb="mod" data-at="${at.id}" data-i="${i}" title="Tap to re-order or remove">${m.op === 'x' ? `×${m.n}` : sign(m.n)}</button>`)
      .join('<span class="cb-arrow">→</span>');
    const blockers = at.blockers
      .map(
        (bid, i) => `<div class="cb-blocker">${S.cards[bid] ? cardHTML(S.cards[bid], 'combat') : ''}
          ${(iAttack || iDefend) && at.blockers.length > 1 ? `<div class="cb-bbtns"><button class="btn tiny" data-cb="bup" data-at="${at.id}" data-i="${i}" title="Earlier">‹</button><button class="btn tiny" data-cb="bdown" data-at="${at.id}" data-i="${i}" title="Later">›</button></div>` : ''}
          ${iDefend ? `<button class="btn tiny cb-x" data-cb="unblock" data-card="${bid}" title="Stop blocking">✕</button>` : ''}</div>`,
      )
      .join('');
    const blockSec = `<div class="cb-blockers">${blockers || `<div class="cb-noblock">${iDefend ? 'drop a blocker' : 'unblocked'}</div>`}</div>`;
    const attSec = `<div class="cb-att">${att ? cardHTML(att, 'combat') : ''}${att && att.pile ? `<span class="cb-count">${at.count || 1}×</span>` : ''}${iAttack ? `<button class="btn tiny cb-x" data-cb="unattack" data-at="${at.id}" title="Stop attacking">✕</button>` : ''}</div>`;
    return `<div class="cb-col" data-drop="block" data-attack="${at.id}">
      <div class="cb-dmg" title="Damage if it connects">${at.dmg == null ? '?' : at.dmg}</div>
      ${mods ? `<div class="cb-mods">${mods}</div>` : ''}
      ${iAttack ? blockSec + attSec : attSec + blockSec}
      ${iAttack && combatMods ? `<div class="cb-btns"><button class="btn tiny" data-cb="plus" data-at="${at.id}">+X</button><button class="btn tiny" data-cb="times" data-at="${at.id}">×N</button>${at.mods.length ? `<button class="btn tiny" data-cb="reset" data-at="${at.id}">reset</button>` : ''}</div>` : ''}
    </div>`;
  }

  /** Targets (player + their planeswalkers/battles) with their columns. Shared by computer and phone. */
  function combatTargetsHTML(def) {
    const cb = S.combat;
    const defP = playerById(def);
    const iAttack = cb.attacker === S.you;
    const targets = [{ kind: 'player', id: def }];
    for (const id of defP ? defP.zones.battlefield : []) {
      const c = S.cards[id];
      if (c && /\b(Planeswalker|Battle)\b/.test(c.typeLine || '')) targets.push({ kind: 'pw', id });
    }
    const atFor = (t) => cb.attacks.filter((a) => a.target.kind === t.kind && a.target.id === t.id);
    const total = (list) => list.reduce((s, a) => s + (a.dmg || 0), 0);
    const html = targets
      .map((t) => {
        const list = atFor(t);
        const cols = list.map((a) => combatColumnHTML(a, cb)).join('');
        if (t.kind === 'player')
          return `<div class="cb-target player" data-drop="attack" data-tkind="player" data-tid="${t.id}" style="flex:${Math.max(2, list.length + 1)} 1 0">
            <div class="cb-tlabel"><span class="dot" style="background:${esc(defP ? defP.color : '#888')}"></span>${esc(def === S.you ? 'You' : defP ? defP.name : '?')}
              <span class="muted">${defP ? defP.life : '?'} life</span><span class="cb-sum" title="Damage at the player if everything connects">${total(list)}</span></div>
            <div class="cb-cols">${cols || `<div class="cb-empty">${iAttack ? 'drop attackers here' : 'no attackers'}</div>`}</div></div>`;
        const pw = S.cards[t.id];
        // planeswalkers / battles use their card as the header; their area grows with each attacker
        return `<div class="cb-target pw" data-drop="attack" data-tkind="pw" data-tid="${t.id}" style="flex:${list.length || 0.01} 0 auto">
          <div class="cb-pwhead">${cardHTML(pw, 'combat')}<span class="cb-sum">${total(list)}</span></div>
          <div class="cb-cols">${cols}</div></div>`;
      })
      .join('');
    return { html, playerTotal: total(atFor(targets[0])) };
  }

  /** Printed creatures, and things an effect has made a creature (Spacecraft). */
  const isCreatureNow = (c) => !!c && (/\bCreature\b/.test((c.flipped && c.backTypeLine) || c.typeLine || '') || !!(c.stats && c.stats.creature));

  /** Creatures you could still attack or block with (computer overlay's bottom row). */
  function combatAvailable() {
    const cb = S.combat;
    const mine = me();
    if (!mine) return [];
    const iAttack = cb.attacker === S.you;
    const defending = cb.attacks.some((a) => a.defender === S.you);
    if (!iAttack && !defending) return [];
    const busy = new Set(iAttack ? cb.attacks.map((a) => a.cardId) : cb.attacks.flatMap((a) => a.blockers));
    return mine.zones.battlefield.map((id) => S.cards[id]).filter((c) => c && !c.hidden && isCreatureNow(c) && !c.tapped && !busy.has(c.id) && (!c.pile || c.pile.able > 0));
  }

  function combatBarHTML(playerTotal) {
    const cb = S.combat;
    const iAttack = cb.attacker === S.you;
    const inIt = cb.participants.includes(S.you);
    const ready = cb.participants
      .map((id) => `<span class="cb-chip ${cb.done[id] ? 'ok' : ''}">${esc(id === S.you ? 'You' : (playerById(id) || {}).name || '?')} ${cb.done[id] ? '✓' : '…'}</span>`)
      .join('');
    const iAttack2 = cb.attacker === S.you;
    const split = !U.phone && boardView === 'grid';
    return `<span class="cb-total">Total <b>${playerTotal}</b></span><span class="cb-ready">${ready}</span><span class="spacer"></span>
      <span class="cb-zoom"><button class="btn small" data-cb="zout" title="Smaller">−</button><button class="btn small" data-cb="zin" title="Bigger">+</button></span>
      ${iAttack2 ? `<button class="btn small ${combatMods ? 'on' : ''}" data-cb="mods" title="Show +X / ×N buttons on every attacker">Modifiers</button>` : ''}
      ${split ? `<button class="btn small" data-cb="split">${combatSplit ? 'Full screen' : 'Per player'}</button>` : ''}
      ${U.phone ? '' : '<button class="btn small" data-cb="hide">View battlefield</button>'}
      ${iAttack && !U.phone ? '<button class="btn small ghost" data-cb="cancel">Cancel combat</button>' : ''}
      ${inIt ? `<button class="btn ${cb.done[S.you] ? '' : 'primary'} cb-donebtn" data-cb="done">${cb.done[S.you] ? 'Not done yet' : 'Done ✓'}</button>` : ''}`;
  }

  let combatHidden = false;
  let lastCombatKey = null;
  let combatMods = false; // show the +X / ×N buttons on every attacker
  let combatSplit = Store.get('mtgtt.combatSplit') === true; // All battlefields: combat over each player instead of full screen
  const ZOOM_KEY = () => `mtgtt.combatZoom.${U.phone ? 'phone' : 'desktop'}`;
  const combatZoom = () => clamp(Number(Store.get(ZOOM_KEY())) || 1, 0.5, 2.5);
  /** Card width in the combat screen: bigger by default, zoom remembered on this device. */
  const combatCardW = (base) => `${Math.round(base * combatZoom())}px`;

  /** Computer: combat is a see-through layer over the whole table. */
  function renderCombat() {
    const box = $('#combat');
    const cb = S.combat;
    const isActive = S.turn.active === S.you;
    $('#btn-combat').hidden = !isActive || !!cb;
    const key = cb ? cb.attacker : null;
    if (key !== lastCombatKey) combatHidden = false; // a new combat always opens the overlay
    lastCombatKey = key;
    let back = $('#combat-back');
    if (!cb || U.phone) {
      renderCombatCells(false); // also clear the per-player layers
      box.hidden = true;
      box.innerHTML = '';
      if (back) back.hidden = true;
      return;
    }
    if (!back) {
      back = document.createElement('button');
      back.id = 'combat-back';
      back.className = 'btn primary combat-back';
      back.innerHTML = `${ICONS.sword}<span>Back to combat</span>`;
      back.addEventListener('click', () => {
        combatHidden = false;
        render();
      });
      document.body.appendChild(back);
    }
    const split = combatSplit && boardView === 'grid';
    renderCombatCells(split && !combatHidden);
    box.hidden = combatHidden || split;
    back.hidden = !combatHidden;
    if (combatHidden) return;
    if (split) {
      // just the bar, at the bottom
      box.hidden = false;
      box.className = 'combat combat-ov split';
      box.innerHTML = `<div class="cbo-bar">${combatBarHTML(cb.attacks.filter((a) => a.target.kind === 'player').reduce((n, a) => n + (a.dmg || 0), 0))}</div>`;
      return;
    }
    const def = currentCombatDef();
    const defP = playerById(def);
    const attP = playerById(cb.attacker);
    const defs = combatDefenders();
    const t = combatTargetsHTML(def);
    const avail = combatAvailable();
    const iAttack = cb.attacker === S.you;
    box.className = 'combat combat-ov';
    box.style.setProperty('--cbw', combatCardW(110));
    box.innerHTML = `<div class="cbo-top">
        ${defs.length > 1 ? '<button class="btn small" data-cb="prev">◀</button>' : ''}
        <span>${esc(iAttack ? 'You' : attP ? attP.name : '?')} attacking <b>${esc(def === S.you ? 'you' : defP ? defP.name : '?')}</b></span>
        ${defs.length > 1 ? '<button class="btn small" data-cb="next">▶</button>' : ''}
      </div>
      <div class="cbo-main"><div class="cbo-inner">${t.html}</div></div>
      ${avail.length ? `<div class="cbo-avail"><span class="cbo-lbl">${iAttack ? 'Drag up to attack' : 'Drag up to block'}</span><div class="cbo-cards">${avail.map((c) => cardHTML(c, 'avail')).join('')}</div></div>` : ''}
      <div class="cbo-bar">${combatBarHTML(t.playerTotal)}</div>`;
  }

  /** All battlefields + "Per player": each player's square gets its own combat layer. */
  function renderCombatCells(on) {
    const cb = S.combat;
    for (const el of $$('.cb-cell')) if (!on || !cb || !el.closest('.player-area.in-grid')) el.remove();
    if (!on || !cb) return;
    const avail = combatAvailable();
    for (const p of S.players) {
      const area = areaEl(p.id);
      if (!area || !area.classList.contains('in-grid')) continue;
      const bf = $('.bf', area);
      let el = $('.cb-cell', bf);
      if (!el) {
        el = document.createElement('div');
        el.className = 'cb-cell';
        el.addEventListener('click', (e) => combatClick(e));
        bf.appendChild(el);
      }
      el.style.setProperty('--cbw', combatCardW(70));
      const isAttacker = p.id === cb.attacker;
      let html = '';
      if (isAttacker) {
        html = `<div class="cbc-head">${ICONS.sword}<span>${esc(p.id === S.you ? 'You are' : `${p.name} is`)} attacking</span></div>`;
        if (p.id === S.you) html += avail.length ? `<div class="cbo-cards cbc-avail">${avail.map((c) => cardHTML(c, 'avail')).join('')}</div><div class="muted small">Drag onto a player or planeswalker</div>` : '<div class="muted small">No untapped creatures left</div>';
      } else {
        const t = combatTargetsHTML(p.id);
        html = `<div class="cbo-main"><div class="cbo-inner">${t.html}</div></div>`;
        if (p.id === S.you && avail.length) html += `<div class="cbo-cards cbc-avail">${avail.map((c) => cardHTML(c, 'avail')).join('')}</div>`;
      }
      if (el.dataset.html !== html) {
        el.dataset.html = html;
        el.innerHTML = html;
      }
    }
  }

  $('#combat').addEventListener('click', (e) => combatClick(e));

  async function combatClick(e) {
    const b = e.target.closest('[data-cb]');
    if (!b || !S.combat) return;
    const at = S.combat.attacks.find((a) => a.id === b.dataset.at);
    switch (b.dataset.cb) {
      case 'hide':
        combatHidden = true;
        return render();
      case 'mods':
        combatMods = !combatMods;
        return render();
      case 'zin':
      case 'zout':
        Store.set(ZOOM_KEY(), clamp(combatZoom() * (b.dataset.cb === 'zin' ? 1.15 : 1 / 1.15), 0.5, 2.5));
        for (const el of $$('.cb-cell')) el.dataset.html = '';
        return render();
      case 'split':
        combatSplit = !combatSplit;
        Store.set('mtgtt.combatSplit', combatSplit);
        return render();
      case 'prev':
        return switchCombatDef(-1);
      case 'next':
        return switchCombatDef(1);
      case 'done':
        return act({ type: 'combatDone', value: !S.combat.done[S.you] });
      case 'cancel':
        if (await confirmBox('Cancel combat?', 'All attackers and blockers are cleared and nothing is tapped.', 'Cancel combat', true)) act({ type: 'combatCancel' });
        return;
      case 'unattack':
        return act({ type: 'removeAttack', attackId: b.dataset.at });
      case 'unblock':
        return act({ type: 'unblock', cardId: b.dataset.card });
      case 'plus': {
        const n = await askNumber('Add how much damage? (use a minus number to reduce)', 1);
        if (n) act({ type: 'combatMod', attackId: b.dataset.at, op: '+', n });
        return;
      }
      case 'times': {
        const n = await askNumber('Multiply the damage by?', 2);
        if (n != null) act({ type: 'combatMod', attackId: b.dataset.at, op: 'x', n });
        return;
      }
      case 'reset':
        return act({ type: 'combatMod', attackId: b.dataset.at, op: 'reset' });
      case 'mod': {
        const i = Number(b.dataset.i);
        const r = b.getBoundingClientRect();
        return showMenu(
          [
            { header: 'Damage change (applied left to right)' },
            { label: '◀ Apply earlier', disabled: i === 0, fn: () => act({ type: 'combatMod', attackId: at.id, op: 'move', index: i, dir: 'left' }) },
            { label: 'Apply later ▶', disabled: i === at.mods.length - 1, fn: () => act({ type: 'combatMod', attackId: at.id, op: 'move', index: i, dir: 'right' }) },
            S.combat.attacker === S.you ? { label: 'Remove', fn: () => act({ type: 'combatMod', attackId: at.id, op: 'remove', index: i }) } : null,
          ],
          r.left,
          r.bottom,
        );
      }
      case 'bup':
      case 'bdown': {
        const i = Number(b.dataset.i);
        const j = b.dataset.cb === 'bup' ? i - 1 : i + 1;
        if (j < 0 || j >= at.blockers.length) return;
        const order = at.blockers.slice();
        [order[i], order[j]] = [order[j], order[i]];
        return act({ type: 'orderBlockers', attackId: at.id, order });
      }
      default:
    }
  }

  /** Dropping a creature into the combat box. */
  function combatDrop(c, t) {
    const cb = S.combat;
    if (!cb || !c || c.zone !== 'battlefield') return false;
    if (t.dataset.drop === 'attack') {
      if (cb.attacker !== S.you) return toast('Drop your creature on an attacker\'s column to block it.'), true;
      const target = { kind: t.dataset.tkind, id: t.dataset.tid };
      if (c.pile) {
        askNumber(`How many ${c.name} attack? (${c.pile.able} can)`, c.pile.able).then((n) => {
          if (n) act({ type: 'declareAttack', cardId: c.id, target, count: n });
        });
        return true;
      }
      act({ type: 'declareAttack', cardId: c.id, target });
      return true;
    }
    if (t.dataset.drop === 'block') {
      const at = cb.attacks.find((a) => a.id === t.dataset.attack);
      if (!at) return true;
      if (cb.attacker === S.you && c.zp === S.you) act({ type: 'declareAttack', cardId: c.id, target: at.target });
      else act({ type: 'block', attackId: at.id, cardId: c.id });
      return true;
    }
    return false;
  }

  /* =========================================================== requests */

  const shownRequests = new Set();

  function renderRequests() {
    const mineOut = (S.requests || []).filter((r) => r.from === S.you);
    const incoming = (S.requests || []).filter((r) => r.to === S.you);
    const banners = $('#banners');
    for (const el of $$('.req-out', banners)) if (!mineOut.some((r) => r.id === el.dataset.req)) el.remove();
    for (const r of mineOut) {
      if ($(`.req-out[data-req="${r.id}"]`, banners)) continue;
      const to = playerById(r.to);
      const div = document.createElement('div');
      div.className = 'banner req-out';
      div.dataset.req = r.id;
      div.innerHTML = `<span>Waiting for <b>${esc(to ? to.name : '?')}</b> to allow: ${esc(r.text)}</span><button class="btn small" data-cancel="${r.id}">Cancel</button>`;
      banners.appendChild(div);
    }
    for (const r of incoming) {
      if (shownRequests.has(r.id)) continue;
      shownRequests.add(r.id);
      const from = playerById(r.from);
      dialog({
        title: `${from ? from.name : 'Someone'} is asking`,
        body: `<p class="req-text">${esc(from ? from.name : 'Someone')} wants to <b>${esc(r.text)}</b>.</p>`,
        buttons: [
          { label: 'Deny', value: 'deny', cls: 'deny' },
          { label: 'Allow', value: 'allow', cls: 'allow' },
        ],
        noDismiss: true,
        onMount(root, close) {
          root.dataset.req = r.id;
          root.classList.add('req-modal');
          // close automatically if the request disappears (cancelled / answered elsewhere)
          const timer = setInterval(() => {
            if (!S || !(S.requests || []).some((x) => x.id === r.id)) {
              clearInterval(timer);
              close('gone');
            }
          }, 500);
        },
      }).then(({ value }) => {
        if (value === 'allow' || value === 'deny') act({ type: 'respond', requestId: r.id, allow: value === 'allow' });
      });
    }
  }

  $('#banners').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cancel]');
    if (b) act({ type: 'cancelRequest', requestId: b.dataset.cancel });
    const m = e.target.closest('[data-mode]');
    if (m) {
      if (m.dataset.mode === 'done') finishMode();
      else if (m.dataset.mode === 'n+' || m.dataset.mode === 'n-') {
        if (mode) mode.n = clamp((mode.n || 1) + (m.dataset.mode === 'n+' ? 1 : -1), 1, 20);
        renderModeBanner();
      } else cancelMode();
    }
  });

  /* ======================================== proliferate / attach modes */

  /** Life: slide right for damage, left for gain, ±1 to fine-tune. Applied when the window closes. */
  let lifeOpen = false;
  function lifeDialog(pid) {
    if (!S || lifeOpen) return;
    const p = playerById(pid);
    if (!p) return;
    lifeOpen = true;
    let delta = 0;
    const counters = Object.entries(p.counters || {});
    const cmds = S.format === 'commander' ? Object.values(S.cards).filter((c) => c.isCommander && c.owner !== pid && !c.isToken) : [];
    const top = Math.max(2 * p.life, p.life + 10, 20);
    dialog({
      title: `${p.id === S.you ? 'Your' : `${p.name}'s`} life`,
      body: `<div class="lf-now"><span class="lf-old">${p.life}</span><span class="lf-arrow">→</span><input type="number" class="lf-type" value="${p.life}" title="Type the new life total"><span class="lf-desc muted"></span></div>
        <div class="lf-slide"><span class="muted small">0</span><input type="range" min="${Math.min(0, p.life)}" max="${top}" step="1" value="${p.life}" class="lf-range"><span class="muted small">${top}</span></div>
        <div class="row gap lf-btns"><button class="btn" data-lf="-1">−1</button><button class="btn" data-lf="1">+1</button></div>
        <p class="muted small" style="margin:0">Closes and applies when you click outside or press Done.</p>
        ${counters.length || cmds.length ? '<div class="sect-title">Counters &amp; commander damage</div>' : ''}
        ${counters.map(([k, v]) => `<div class="kv"><span class="k">${esc(k)}</span><span class="v">${v}</span><button class="btn tiny" data-pc="${esc(k)}" data-d="-1">−</button><button class="btn tiny" data-pc="${esc(k)}" data-d="1">+</button></div>`).join('')}
        ${cmds
          .map((c) => {
            const owner = playerById(c.owner);
            const v = (p.cmdDamage || {})[c.id] || 0;
            return `<div class="kv"><span class="k">${esc(owner ? owner.name : '?')} · ${esc(c.name)}</span><span class="v">${v}</span><button class="btn tiny" data-cmd="${c.id}" data-d="-1">−</button><button class="btn tiny" data-cmd="${c.id}" data-d="1">+</button></div>`;
          })
          .join('')}
        <button class="btn small" data-pcadd="1">+ Player counter (poison, energy…)</button>`,
      buttons: [{ label: 'Done', value: 'ok', primary: true }],
      onMount(root) {
        root.classList.add('life-modal');
        const range = root.querySelector('.lf-range');
        const typed = root.querySelector('.lf-type');
        const draw = (skipTyped) => {
          if (!skipTyped) typed.value = String(p.life + delta);
          root.querySelector('.lf-desc').textContent = delta < 0 ? `lose ${-delta}` : delta > 0 ? `gain ${delta}` : '';
          range.value = String(p.life + delta);
        };
        range.addEventListener('input', () => {
          delta = Number(range.value) - p.life;
          draw();
        });
        typed.addEventListener('input', () => {
          const v = Number.parseInt(typed.value, 10);
          if (!Number.isFinite(v)) return;
          delta = v - p.life;
          draw(true);
        });
        typed.dataset.noenter = '';
        root.addEventListener('click', async (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.dataset.lf) {
            delta += Number(b.dataset.lf);
            draw();
          }
          if (b.dataset.pc) act({ type: 'playerCounter', playerId: pid, name: b.dataset.pc, delta: Number(b.dataset.d) });
          if (b.dataset.cmd) act({ type: 'cmdDamage', playerId: pid, sourceId: b.dataset.cmd, delta: Number(b.dataset.d) });
          if (b.dataset.pcadd) {
            const n = await askText('Add a player counter', 'poison');
            if (n) act({ type: 'playerCounter', playerId: pid, name: n, delta: 1 });
          }
        });
      },
    }).then(() => {
      lifeOpen = false;
      // closing the window (Done, or clicking outside) applies the change; Undo fixes mistakes
      if (delta) act({ type: 'life', playerId: pid, delta });
    });
  }

  /** At 0 life (or 10 poison / 21 commander damage) ask whether you're out. */
  const deadPrompted = {};
  function checkDeath() {
    const m = me();
    if (!m || m.out || !S.turn.active || (S.setup && S.setup.stage !== 'done')) return;
    const poison = Object.entries(m.counters || {}).find(([k]) => /poison/i.test(k));
    const cmd = Object.values(m.cmdDamage || {}).some((v) => v >= 21);
    const reason = m.life <= 0 ? `You're at ${m.life} life.` : poison && poison[1] >= 10 ? `You have ${poison[1]} poison counters.` : cmd ? "You've taken 21 commander damage from one commander." : null;
    const key = `${S.id}:${reason}`;
    if (!reason) {
      for (const k of Object.keys(deadPrompted)) if (k.startsWith(`${S.id}:`)) delete deadPrompted[k];
      return;
    }
    if (deadPrompted[key]) return;
    deadPrompted[key] = true;
    confirmBox('Are you out?', `${reason} Are you out of the game? (Undo or "Back in the game" if not.)`, "I'm out", true).then((ok) => {
      if (ok) act({ type: 'setOut', value: true });
    });
  }

  /** Winner banner, with confetti made of the losers' torn-up battlefield cards. */
  function checkWinner() {
    const w = S.winner;
    if (!w) return;
    const key = `mtgtt.won.${S.id}`;
    let seen = null;
    try {
      seen = sessionStorage.getItem(key);
    } catch {
      /* ignore */
    }
    if (seen === String(w.seq)) return;
    try {
      sessionStorage.setItem(key, String(w.seq));
    } catch {
      /* ignore */
    }
    if (firstState) return; // don't replay on reload
    const winner = playerById(w.id);
    const imgs = [];
    for (const pid of w.losers || []) {
      const p = playerById(pid);
      if (p) for (const id of p.zones.battlefield) if (S.cards[id] && S.cards[id].img && !S.cards[id].hidden) imgs.push(S.cards[id].img);
    }
    winBanner(winner ? (winner.id === S.you ? 'You win!' : `${winner.name} wins!`) : 'Game over', imgs);
  }

  function winBanner(text, imgs) {
    const old = $('#win');
    if (old) old.remove();
    const box = document.createElement('div');
    box.id = 'win';
    box.className = 'win';
    box.innerHTML = `<div class="win-card"><div class="win-title">${esc(text)}</div><button class="btn primary" id="win-ok">Nice</button></div>`;
    document.body.appendChild(box);
    box.querySelector('#win-ok').addEventListener('click', () => box.remove());
    const n = 90;
    for (let i = 0; i < n; i++) {
      const bit = document.createElement('div');
      bit.className = 'shred';
      const w = 18 + Math.random() * 30;
      const h = 14 + Math.random() * 34;
      bit.style.width = `${w}px`;
      bit.style.height = `${h}px`;
      if (imgs.length) {
        const img = imgs[i % imgs.length];
        bit.style.backgroundImage = `url("${img}")`;
        bit.style.backgroundSize = '200px 280px';
        bit.style.backgroundPosition = `${-Math.random() * 180}px ${-Math.random() * 250}px`;
      } else bit.style.background = ['#d6a531', '#4f8fe0', '#e05252', '#4caf6a'][i % 4];
      // jagged torn edges
      const j = () => `${Math.round(Math.random() * 22)}%`;
      bit.style.clipPath = `polygon(${j()} 0, 100% ${j()}, calc(100% - ${j()}) 100%, 0 calc(100% - ${j()}))`;
      bit.style.left = `${Math.random() * 100}vw`;
      box.appendChild(bit);
      const dur = 2600 + Math.random() * 2600;
      const drift = (Math.random() - 0.5) * 260;
      const spin = (Math.random() - 0.5) * 1080;
      bit.animate(
        [
          { transform: `translate(0, -60px) rotate(0deg)`, opacity: 1 },
          { transform: `translate(${drift}px, 110vh) rotate(${spin}deg)`, opacity: 0.9 },
        ],
        { duration: dur, delay: Math.random() * 1400, easing: 'cubic-bezier(.3,.1,.6,1)', fill: 'both' },
      ).onfinish = () => bit.remove();
    }
  }

  function startProliferate() {
    mode = { kind: 'proliferate', cards: new Set(), players: new Set(), n: 1 };
    hideMenu();
    render();
  }

  function startAttach(c) {
    mode = { kind: 'attach', cardId: c.id, name: c.name };
    hideMenu();
    render();
  }

  function cancelMode() {
    mode = null;
    render();
  }

  function finishMode() {
    if (mode && mode.kind === 'proliferate') act({ type: 'proliferate', cardIds: [...mode.cards], playerIds: [...mode.players], n: mode.n || 1 });
    mode = null;
    render();
  }

  /** Returns true if the click was used by a mode. */
  function modeClick(target) {
    if (!mode) return false;
    if (mode.kind === 'proliferate') {
      const cardEl2 = target.closest('.card[data-id]');
      const pl = target.closest('[data-act="pick-player"], .plife[data-pid]');
      if (cardEl2) {
        const c = getCard(cardEl2.dataset.id);
        if (c && c.zone === 'battlefield') mode.cards.has(c.id) ? mode.cards.delete(c.id) : mode.cards.add(c.id);
      } else if (pl) {
        const id = pl.dataset.pid;
        mode.players.has(id) ? mode.players.delete(id) : mode.players.add(id);
      } else return false;
      render();
      return true;
    }
    if (mode.kind === 'attach') {
      const cardEl2 = target.closest('.card[data-id]');
      if (!cardEl2) return false;
      const t = getCard(cardEl2.dataset.id);
      if (!t || t.zone !== 'battlefield' || t.id === mode.cardId) return true;
      act({ type: 'attach', cardId: mode.cardId, targetId: t.id });
      mode = null;
      render();
      return true;
    }
    return false;
  }

  function renderModeBanner() {
    const banners = $('#banners');
    let el = $('.mode-banner', banners);
    if (!mode) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.className = 'banner mode-banner';
      banners.prepend(el);
    }
    el.innerHTML =
      mode.kind === 'proliferate'
        ? `<span><b>Proliferate:</b> ${U.phone ? 'tap' : 'click'} permanents and players with counters (${mode.cards.size + mode.players.size} picked)</span>
           <span class="prolif-n"><button class="btn small" data-mode="n-">−</button><b>${mode.n || 1}×</b><button class="btn small" data-mode="n+">+</button></span>
           <button class="btn small primary" data-mode="done">Done</button><button class="btn small" data-mode="cancel">Cancel</button>`
        : `<span><b>Attach ${esc(mode.name)}:</b> ${U.phone ? 'tap' : 'click'} the creature to attach it to</span><button class="btn small" data-mode="cancel">Cancel</button>`;
  }

  /* ================================================== pointer: drag / pan */

  let drag = null;
  let pan = null;

  function dropTargetAt(x, y) {
    const el = document.elementFromPoint(x, y);
    return el ? el.closest('[data-drop]') : null;
  }

  let pileCtx = null; // which group of a pile was right-clicked
  document.addEventListener(
    'contextmenu',
    (e) => {
      const seg = e.target.closest('[data-pseg]');
      pileCtx = seg ? seg.dataset.pseg : null;
    },
    true,
  );
  document.addEventListener('click', (e) => {
    const pp = e.target.closest('[data-pp]');
    if (pp) {
      e.stopPropagation();
      return act({ type: 'pilePrompt', cardId: pp.dataset.card, which: pp.dataset.pp, yes: !!pp.dataset.yes });
    }
    const seg = e.target.closest('[data-pseg]');
    if (seg) {
      e.stopPropagation();
      const c = getCard(seg.dataset.card);
      if (c && c.pile) pileMoveDialog(c, seg.dataset.pseg);
    }
  });

  /** Move tokens between a pile's groups ("move to tapped" with a ticker for how many). */
  async function pileMoveDialog(c, from = 'able', to = null) {
    if (!to) to = from === 'tapped' ? 'able' : 'tapped';
    const opts = (sel) => ['able', 'tapped', 'sick'].map((k) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${PILE_LABEL[k]} (${c.pile[k]})</option>`).join('');
    const { value, root } = await dialog({
      title: `${c.name} pile`,
      body: `<div class="row gap pm-row"><label class="form">Move from <select id="pm-from">${opts(from)}</select></label>
          <label class="form">to <select id="pm-to">${opts(to)}</select></label></div>
        <div class="row gap pm-row"><button class="btn" data-pm="-1">−</button><input id="pm-n" type="number" min="1" value="1" style="width:80px;text-align:center"><button class="btn" data-pm="1">+</button>
          <button class="btn small" data-pm="all">all</button></div>`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Move', value: 'ok', primary: true }],
      onMount(r) {
        const n = r.querySelector('#pm-n');
        r.addEventListener('click', (e) => {
          const b = e.target.closest('[data-pm]');
          if (!b) return;
          const max = c.pile[r.querySelector('#pm-from').value];
          n.value = String(b.dataset.pm === 'all' ? max : clamp((Number(n.value) || 0) + Number(b.dataset.pm), 1, Math.max(1, max)));
        });
      },
    });
    if (value !== 'ok') return;
    act({ type: 'pileMove', cardId: c.id, from: root.querySelector('#pm-from').value, to: root.querySelector('#pm-to').value, n: Number(root.querySelector('#pm-n').value) || 1 });
  }

  /** "Create token copies" — piles also ask which group the new tokens join. */
  async function copiesDialog(c, state) {
    const st = state || 'sick';
    const { value, root } = await dialog({
      title: `Token copies of ${c.name}`,
      body: `<div class="row gap"><button class="btn" data-cp="-1">−</button><input id="cp-n" type="number" min="1" value="1" style="width:80px;text-align:center"><button class="btn" data-cp="1">+</button></div>
        ${c.pile ? `<label class="form">They join <select id="cp-state">${['able', 'tapped', 'sick'].map((k) => `<option value="${k}" ${k === st ? 'selected' : ''}>${PILE_LABEL[k]}</option>`).join('')}</select></label>
          <p class="muted small" style="margin:0">Enters tapped → Tapped. Has haste → Able. Otherwise creatures → Can't tap.</p>` : ''}`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Create', value: 'ok', primary: true }],
      onMount(r) {
        const n = r.querySelector('#cp-n');
        r.addEventListener('click', (e) => {
          const b = e.target.closest('[data-cp]');
          if (b) n.value = String(Math.max(1, (Number(n.value) || 1) + Number(b.dataset.cp)));
        });
      },
    });
    if (value !== 'ok') return;
    const n = Number.parseInt(root.querySelector('#cp-n').value, 10) || 1;
    act({ type: 'clone', cardId: c.id, count: n, ...(c.pile ? { pileState: root.querySelector('#cp-state').value } : {}) });
  }

  // middle-click a card to highlight it (targeting) in your colour
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 1 || !S) return;
    const el = e.target.closest('.card[data-id]');
    if (!el) return;
    e.preventDefault();
    const c = getCard(el.dataset.id);
    if (c && !c.offstage) act({ type: 'highlight', cardId: c.id });
  });
  document.addEventListener('auxclick', (e) => {
    if (e.button === 1 && e.target.closest('.card[data-id]')) e.preventDefault();
  });

  function zoneHoldStart(e, zEl) {
    const zone = zEl.dataset.zone;
    const mine = me();
    if (!mine || !mine.zonePos) return;
    const zm = { el: zEl, zone, sx: e.clientX, sy: e.clientY, active: false, start: { ...mine.zonePos[zone] } };
    zm.cur = { ...zm.start };
    zm.timer = setTimeout(() => {
      if (zoneMove !== zm || (drag && drag.started)) return;
      drag = null; // holding moves the zone, not the top card
      zm.active = true;
      const bfEl = zEl.closest('.bf');
      zm.z = (views[bfEl ? bfEl.dataset.pid : S.you] || { z: 1 }).z;
      zEl.classList.add('zone-moving');
      hidePreview();
      document.body.style.userSelect = 'none';
    }, Math.max(300, holdMs()));
    zoneMove = zm;
  }
  /** returns true when the zone move used this event */
  function zoneHoldMove(e) {
    const zm = zoneMove;
    if (!zm) return false;
    if (!zm.active) {
      if (Math.hypot(e.clientX - zm.sx, e.clientY - zm.sy) >= 6) {
        clearTimeout(zm.timer); // a quick drag: move the top card instead
        zoneMove = null;
      }
      return false;
    }
    zm.cur = {
      x: clamp(Math.round(zm.start.x + (e.clientX - zm.sx) / zm.z), 0, S.table.w - 100),
      y: clamp(Math.round(zm.start.y + (e.clientY - zm.sy) / zm.z), 0, S.table.h - 140),
    };
    zm.el.style.left = `${zm.cur.x}px`;
    zm.el.style.top = `${zm.cur.y}px`;
    return true;
  }
  function zoneHoldEnd() {
    const zm = zoneMove;
    if (!zm) return false;
    clearTimeout(zm.timer);
    zoneMove = null;
    if (!zm.active) return false;
    zm.el.classList.remove('zone-moving');
    document.body.style.userSelect = '';
    zoneClickBlock = true;
    setTimeout(() => (zoneClickBlock = false), 0);
    if (zm.cur.x !== zm.start.x || zm.cur.y !== zm.start.y) act({ type: 'moveZone', zone: zm.zone, x: zm.cur.x, y: zm.cur.y });
    return true;
  }

  document.addEventListener('pointerdown', (e) => {
    if (pilePop && e.target.closest && !e.target.closest('#pile-pop, #menu') && !(e.target.closest('.card[data-id]') && e.target.closest('.card[data-id]').dataset.id === pilePop.id)) hidePilePop();
    if (U.phone || e.button !== 0 || $('#game').hidden) return;
    hideMenu(e);
    const dieE = e.target.closest('.bf .die');
    if (dieE) return onDieDown(e, dieE);
    const zEl = e.target.closest('.bfzone');
    if (zEl && !mode) {
      if (zEl.classList.contains('mine')) zoneHoldStart(e, zEl);
      if (!e.target.closest('.card[data-id]')) return; // no panning from a zone
    }
    const el = e.target.closest('.card[data-id]');
    if (e.target.closest('[data-pp], [data-pseg]')) return;
    if (el && !el.closest('.token-results') && !el.closest('.modal')) {
      if (mode) return;
      const c = getCard(el.dataset.id);
      if (!c) return;
      const r = el.getBoundingClientRect();
      let offX = 50;
      let offY = 70;
      if (!el.classList.contains('tapped')) {
        offX = ((e.clientX - r.left) / r.width) * 100;
        offY = ((e.clientY - r.top) / r.height) * 140;
      }
      drag = { id: c.id, card: c, el, ctx: el.dataset.ctx, sx: e.clientX, sy: e.clientY, offX, offY, started: false, w: r.width, h: r.height };
      if (drag.ctx === 'bf' && clickOpensMenu(c)) {
        // hold-to-tap: holding still for a moment taps; a quick click opens the menu
        const d0 = drag;
        d0.holdTimer = setTimeout(() => {
          if (drag !== d0 || d0.started) return;
          d0.held = true;
          el.classList.add('hold-flash');
          setTimeout(() => el.classList.remove('hold-flash'), 250);
          act({ type: 'tap', cardId: c.id });
        }, holdMs());
      }
      if (el.classList.contains('tapped')) {
        drag.w = r.height;
        drag.h = r.width;
      }
      return;
    }
    const bf = e.target.closest('.bf');
    if (bf && !e.target.closest('.bf-controls') && !e.target.closest('.ppanel')) {
      const v = views[bf.dataset.pid];
      pan = { pid: bf.dataset.pid, bf, sx: e.clientX, sy: e.clientY, ox: v.x, oy: v.y };
      bf.classList.add('panning');
      e.preventDefault();
    }
    const vh = e.target.closest('.viewer .vh');
    if (vh && !e.target.closest('button, input')) {
      const box = $('#viewer').getBoundingClientRect();
      pan = { viewer: true, sx: e.clientX, sy: e.clientY, ox: box.left, oy: box.top };
      e.preventDefault();
    }
  });

  let lastHoverTarget = null;
  document.addEventListener('pointermove', (e) => {
    if (U.phone) return;
    if (zoneHoldMove(e)) return;
    if (pan) {
      if (pan.viewer) {
        const v = $('#viewer');
        v.style.left = `${pan.ox + e.clientX - pan.sx}px`;
        v.style.top = `${Math.max(48, pan.oy + e.clientY - pan.sy)}px`;
        v.style.right = 'auto';
        return;
      }
      const v = views[pan.pid];
      v.x = pan.ox + e.clientX - pan.sx;
      v.y = pan.oy + e.clientY - pan.sy;
      v.auto = false;
      applyView(pan.pid);
      return;
    }
    if (!drag) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
      if (drag.held) return; // it was held to tap: don't also drag it
      clearTimeout(drag.holdTimer);
      drag.started = true;
      hidePreview();
      document.body.style.userSelect = 'none';
      const g = document.createElement('div');
      g.className = 'drag-ghost card';
      g.style.width = `${drag.w}px`;
      g.style.height = `${drag.h}px`;
      g.innerHTML = cardInner(drag.card);
      document.body.appendChild(g);
      drag.ghost = g;
      drag.el.classList.add('dragging-src');
      drag.stack = stackInfo(drag.card);
      drag.extraTop = 0;
      if (drag.stack) {
        drag.wiggle = makeWiggle();
        if (drag.stack.i === 0) {
          // the front card carries the whole stack
          const z = (views[drag.card.zp] || { z: 1 }).z;
          const step = E.STACK_STEP * z;
          const n = drag.stack.arr.length;
          drag.extraTop = (n - 1) * step;
          g.classList.add('stack-ghost');
          g.style.height = `${drag.h + drag.extraTop}px`;
          g.innerHTML = drag.stack.arr
            .slice()
            .reverse()
            .map((id, k) => `<div class="sg-card" style="top:${k * step}px;height:${drag.h}px">${cardInner(S.cards[id])}</div>`)
            .join('');
          drag.srcEls = drag.stack.arr.map((id) => $(`.bf .card[data-id="${id}"]`)).filter(Boolean);
          for (const x of drag.srcEls) x.classList.add('dragging-src');
        }
      }
    }
    const g = drag.ghost;
    if (drag.wiggle && !drag.broken && drag.wiggle(e.clientX)) {
      drag.broken = true;
      toast('Broke it off the stack');
      if (drag.srcEls) for (const x of drag.srcEls) if (x !== drag.el) x.classList.remove('dragging-src');
      g.classList.remove('stack-ghost');
      g.innerHTML = cardInner(drag.card);
      g.style.height = `${drag.h}px`;
      drag.extraTop = 0;
    }
    g.style.left = `${e.clientX - (drag.offX / 100) * drag.w}px`;
    g.style.top = `${e.clientY - (drag.offY / 140) * drag.h - drag.extraTop}px`;
    const t = dropTargetAt(e.clientX, e.clientY);
    const hl = t && t.dataset.drop !== 'bf' ? t : null;
    if (hl !== lastHoverTarget) {
      if (lastHoverTarget) lastHoverTarget.classList.remove('drop-hover');
      if (hl) hl.classList.add('drop-hover');
      lastHoverTarget = hl;
    }
  });

  document.addEventListener('pointerup', (e) => {
    if (U.phone) return;
    if (zoneHoldEnd()) return;
    if (pan) {
      if (pan.bf) pan.bf.classList.remove('panning');
      pan = null;
      return;
    }
    if (!drag) return;
    const d = drag;
    drag = null;
    document.body.style.userSelect = '';
    if (lastHoverTarget) lastHoverTarget.classList.remove('drop-hover');
    lastHoverTarget = null;
    clearTimeout(d.holdTimer);
    if (!d.started) {
      if (d.held) return;
      if (d.ctx === 'bf' && clickOpensMenu(d.card)) {
        const c = getCard(d.id);
        if (c) {
          const el = $(`.card[data-id="${c.id}"]`) || d.el;
          showMenu(cardMenu(c, 'bf'), e.clientX, e.clientY, { anchor: el });
          if (Object.keys(c.counters || {}).length) openCounterPanel(c.id, el);
          if (c.pile) showPilePop(c, el);
        }
      } else if (d.ctx === 'bf') act({ type: 'tap', cardId: d.id });
      else if (d.ctx === 'pile') {
        const pileEl = d.el.closest('[data-pile]');
        if (pileEl) openViewer(S.you, pileEl.dataset.pile);
      } else if (d.ctx === 'libtop') libraryClick(e.clientX, e.clientY);
      else if (d.ctx === 'cmd') {
        const c = getCard(d.id);
        if (c) showMenu(cardMenu(c, 'pile'), e.clientX, e.clientY, { anchor: d.el });
      }
      return;
    }
    d.el.classList.remove('dragging-src');
    if (d.srcEls) for (const x of d.srcEls) x.classList.remove('dragging-src');
    if (d.ghost) d.ghost.remove();
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const t = under ? under.closest('[data-drop]') : null;
    if (t) dropOn(d, t, e.clientX, e.clientY, under);
  });

  /* --------------------------------------------- land / artifact stacks */

  const isStackable = (c) => !!c && !c.hidden && /\b(Land|Artifact)\b/.test((c.flipped && c.backTypeLine) || c.typeLine || '');
  const isCreatureCard = (c) => !!c && /\bCreature\b/.test((c.flipped && c.backTypeLine) || c.typeLine || '');
  /** The stack a battlefield card is in: { arr (front first), i } or null. */
  function stackInfo(c) {
    if (!c || c.zone !== 'battlefield') return null;
    const p = playerById(c.zp);
    for (const arr of (p && p.stacks) || []) {
      const i = arr.indexOf(c.id);
      if (i >= 0) return { arr, i };
    }
    return null;
  }
  /** Shake a card left and right while dragging it to pull it out of its stack. */
  function makeWiggle() {
    let pivot = null;
    let dir = 0;
    const flips = [];
    return (x) => {
      if (pivot === null) pivot = x;
      const d = x - pivot;
      if (Math.abs(d) < 12) return false;
      const nd = Math.sign(d);
      if (dir && nd !== dir) flips.push(performance.now());
      dir = nd;
      pivot = x;
      while (flips.length && performance.now() - flips[0] > 900) flips.shift();
      return flips.length >= 3;
    };
  }
  /**
   * Dropping a land/artifact: onto another one makes (or joins) a stack, a card from the
   * middle of a stack slides through it, and a wiggled card breaks off. Returns true if handled.
   * x/y = where the card's top-left would land on the table; cy = pointer y on screen.
   */
  async function stackDrop(c, pid, x, y, cy, under, broken) {
    if (!isStackable(c)) return false;
    const tEl = under && under.closest('.card[data-id]');
    const t = tEl && tEl.dataset.id !== c.id ? getCard(tEl.dataset.id) : null;
    const st = stackInfo(c);
    const ownStackMove = st && st.i === 0 && !broken && t && st.arr.includes(t.id); // moving a whole stack a little
    if (t && !ownStackMove && t.zone === 'battlefield' && t.zp === pid && isStackable(t) && !(isEquipLike(c) && isCreatureCard(t))) {
      const ts = stackInfo(t);
      let index;
      if (!ts || ts.i === 0) {
        const r = tEl.getBoundingClientRect();
        index = cy > r.top + r.height / 2 ? 0 : ts ? ts.arr.length : 1; // lower half = front, upper half = back
      } else index = ts.i;
      if (c.zone !== 'battlefield' || c.zp !== pid) {
        const r = await act({ type: 'move', cardId: c.id, to: 'battlefield', playerId: pid, x, y });
        if (r.error || r.pending) return true;
      }
      act({ type: 'stackInsert', cardId: c.id, targetId: t.id, index, single: !!broken });
      return true;
    }
    if (st && c.zp === pid) {
      if (broken) {
        act({ type: 'stackBreak', cardId: c.id, x, y });
        return true;
      }
      if (st.i > 0) {
        // not the front card: it just slides through its stack
        const front = S.cards[st.arr[0]];
        const idx = clamp(Math.round((front.y - y) / E.STACK_STEP), 0, st.arr.length - 1);
        act({ type: 'stackInsert', cardId: c.id, targetId: front.id, index: idx });
        return true;
      }
    }
    return false;
  }

  async function dropOn(d, t, cx, cy, under) {
    const c = d.card;
    switch (t.dataset.drop) {
      case 'bf': {
        const pid = t.dataset.player;
        const targetCard = under && under.closest('.card[data-id]');
        {
          const r0 = t.getBoundingClientRect();
          const z0 = views[pid].z;
          const sx = clamp((cx - r0.left) / z0 - d.offX, 0, S.table.w - S.table.cardW);
          const sy = clamp((cy - r0.top) / z0 - d.offY, 0, S.table.h - S.table.cardH);
          if (await stackDrop(c, pid, sx, sy, cy, under, d.broken)) return;
        }
        if (targetCard && targetCard.dataset.id !== c.id && isEquipLike(c)) {
          const host = getCard(targetCard.dataset.id);
          if (host && host.zone === 'battlefield') {
            if (c.zone !== 'battlefield') {
              const r = await act({ type: 'move', cardId: c.id, to: 'battlefield', playerId: S.you });
              if (r.error) return;
            }
            return act({ type: 'attach', cardId: c.id, targetId: host.id });
          }
        }
        const r = t.getBoundingClientRect();
        const z = views[pid].z;
        const x = clamp((cx - r.left) / z - d.offX, 0, S.table.w - S.table.cardW);
        const y = clamp((cy - r.top) / z - d.offY, 0, S.table.h - S.table.cardH);
        if (c.zone === 'battlefield' && c.zp === pid) {
          if (c.attachedTo) await act({ type: 'unattach', cardId: c.id });
          d.el.style.left = `${x}px`;
          d.el.style.top = `${y}px`;
          act({ type: 'position', cardId: c.id, x, y });
        } else act({ type: 'move', cardId: c.id, to: 'battlefield', playerId: pid, x, y });
        break;
      }
      case 'zone': {
        const to = t.dataset.zoneTarget;
        if (to === c.zone && (c.zp === S.you || to !== 'battlefield')) return;
        act({ type: 'move', cardId: c.id, to, pos: 'top' });
        break;
      }
      case 'hand': {
        const index = handIndexAt(cx, c.id);
        if (c.zone === 'hand' && c.zp === S.you) act({ type: 'reorderHand', cardId: c.id, index });
        else act({ type: 'move', cardId: c.id, to: 'hand', pos: index });
        break;
      }
      case 'stack':
        if (c.zone !== 'stack') act({ type: 'move', cardId: c.id, to: 'stack' });
        break;
      case 'attack':
      case 'block':
        combatDrop(c, t);
        break;
      default:
        break;
    }
  }

  /** Where in the hand a card dropped at screen x should go. */
  function handIndexAt(cx, skipId, container = $('#hand')) {
    const els = $$('.card[data-id]', container).filter((el) => el.dataset.id !== skipId);
    let i = 0;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (cx > r.left + r.width / 2) i++;
    }
    return i;
  }

  document.addEventListener('dblclick', (e) => {
    if (U.phone || mode) return;
    const el = e.target.closest('.card[data-id]');
    if (!el) return;
    const c = getCard(el.dataset.id);
    if (!c) return;
    const ctx = el.dataset.ctx;
    if (ctx === 'hand') playFromHand(c, 'battlefield');
    else if (ctx === 'stack') resolveStack(c, true);
    else if (ctx === 'viewer') act({ type: 'move', cardId: c.id, to: 'hand' });
  });

  function playFromHand(c, where) {
    if (where === 'auto') where = isLandCard(c) ? 'battlefield' : 'stack';
    return act({ type: 'move', cardId: c.id, to: where });
  }

  /* ------------------------------------------------------- hold to tap */

  const HOLD_KEY = 'mtgtt.holdTap';
  const holdTapOn = () => Store.get(HOLD_KEY) !== false;
  const holdMs = () => clamp(Number(Store.get('mtgtt.holdMs')) || 170, 60, 600);
  /** With hold-to-tap on, clicking a nonland card opens its menu (unless the card is set to "click taps"). */
  const clickOpensMenu = (c) => !!c && holdTapOn() && !U.phone && !isLandCard(c) && !c.clickTap;

  function resolveStack(c, resolves) {
    if (!resolves) return act({ type: 'move', cardId: c.id, to: 'graveyard' });
    const permanent = isPermanentCard(c);
    return act({ type: 'move', cardId: c.id, to: permanent ? 'battlefield' : 'graveyard' });
  }

  /* ============================================================ preview */

  document.addEventListener('pointerover', (e) => {
    if (U.phone || e.pointerType !== 'mouse' || drag) return;
    if (e.target.closest('#pile-pop')) return;
    const el = e.target.closest('.card[data-id]');
    if (!el || el.closest('.drag-ghost')) return;
    hoveredId = el.dataset.id;
    const c = getCard(el.dataset.id);
    showPreview(c, e.clientX);
  });

  /* ------------------------- token pile panel (pops up beside a pile) */

  let pilePop = null; // { id, el, timer, n }
  function pilePopHTML(c) {
    const n = pilePop.n || 1;
    const row = (k) => {
      const to = ['able', 'tapped', 'sick'].filter((x) => x !== k);
      return `<div class="pp-row ${k}"><span class="pp-lbl">${PILE_LABEL[k]}</span><b class="pp-n">${c.pile[k]}</b>${to
        .map((t) => `<button class="btn tiny" data-pm2="${k}>${t}" ${c.pile[k] ? '' : 'disabled'}>→ ${PILE_LABEL[t]}</button>`)
        .join('')}</div>`;
    };
    return `<div class="pp-head"><b>${esc(c.name)}</b> <span class="muted">×${c.pile.able + c.pile.tapped + c.pile.sick}</span></div>
      <div class="pp-tick">Move <button class="btn tiny" data-pn="-1">−</button><b>${n}</b><button class="btn tiny" data-pn="1">+</button><button class="btn tiny" data-pn="all">all</button></div>
      ${['able', 'tapped', 'sick'].map(row).join('')}
      <div class="pp-foot"><button class="btn tiny" data-pcopy>Create copies…</button><button class="btn tiny" data-psplit>Take one out</button></div>`;
  }
  function showPilePop(c, el) {
    let box = $('#pile-pop');
    if (!box) {
      box = document.createElement('div');
      box.id = 'pile-pop';
      box.className = 'pile-pop';
      document.body.appendChild(box);
      box.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || !pilePop) return;
        const cur = getCard(pilePop.id);
        if (!cur || !cur.pile) return hidePilePop();
        if (b.dataset.pn) {
          const max = Math.max(cur.pile.able, cur.pile.tapped, cur.pile.sick, 1);
          pilePop.n = b.dataset.pn === 'all' ? 999 : clamp((pilePop.n || 1) + Number(b.dataset.pn), 1, max);
          return drawPilePop();
        }
        if (b.dataset.pm2) {
          const [from, to] = b.dataset.pm2.split('>');
          return act({ type: 'pileMove', cardId: cur.id, from, to, n: Math.min(pilePop.n || 1, cur.pile[from]) });
        }
        if (b.dataset.pcopy !== undefined) return copiesDialog(cur, 'sick');
        if (b.dataset.psplit !== undefined) return act({ type: 'pileSplit', cardId: cur.id, n: 1 });
      });
    }
    if (!pilePop || pilePop.id !== c.id) pilePop = { id: c.id, n: 1 };
    pilePop.el = el;
    keepPilePop();
    drawPilePop();
  }
  function drawPilePop() {
    const box = $('#pile-pop');
    const c = pilePop && getCard(pilePop.id);
    if (!box || !c || !c.pile) return hidePilePop();
    box.innerHTML = pilePopHTML(c);
    box.hidden = false;
    const el = $(`.bf .card[data-id="${c.id}"]`) || pilePop.el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const w = box.offsetWidth;
    // left of the card, top lined up (the card menu goes on the right)
    const left = r.left - 8 - w < 4 ? r.right + 8 : r.left - 8 - w;
    box.style.left = `${Math.max(4, left)}px`;
    const cp = $('#cpanel'); // counters panel is also on the left: go under it
    const top = cp ? cp.getBoundingClientRect().bottom + 8 : r.top;
    box.style.top = `${clamp(top, 4, innerHeight - box.offsetHeight - 8)}px`;
  }
  function keepPilePop() {
    if (pilePop) clearTimeout(pilePop.timer);
  }
  function hidePilePopSoon() {
    if (!pilePop) return;
    clearTimeout(pilePop.timer);
    pilePop.timer = setTimeout(hidePilePop, 350);
  }
  function hidePilePop() {
    const box = $('#pile-pop');
    if (box) box.hidden = true;
    pilePop = null;
  }
  renderHooks.push(() => {
    if (pilePop) drawPilePop();
  });
  document.addEventListener('pointerout', (e) => {
    const el = e.target.closest('.card[data-id]');
    if (el && !el.contains(e.relatedTarget)) {
      hoveredId = null;
      hidePreview();
    }
  });

  function showPreview(c, cx) {
    const p = $('#preview');
    if (!c || c.hidden) return hidePreview();
    const imgs = [];
    if (c.img) imgs.push(c.flipped && c.backImg ? c.backImg : c.img);
    if (c.backImg) imgs.push(c.flipped ? c.img : c.backImg);
    const sum = c.zone === 'battlefield' || c.isCommander || c.note ? summaryHTML(c) : '';
    p.innerHTML =
      (sum ? `<div class="psum">${sum}</div>` : '') +
      (imgs.length
        ? imgs.map((u) => `<img src="${esc(large(u))}" alt="">`).join('')
        : `<div class="ptext"><b>${esc(c.name)}</b><br><span class="muted">${esc(c.typeLine || '')}</span>${c.pt ? `<br>${esc(c.pt)}` : ''}<p class="small">${esc(c.oracle || '')}</p></div>`);
    p.hidden = false;
    const w = p.getBoundingClientRect().width;
    const side = $('#game').classList.contains('no-log') ? 0 : 290;
    const left = cx < innerWidth / 2 ? innerWidth - w - side - 16 : 16;
    p.style.left = `${Math.max(8, left)}px`;
    p.style.top = '60px';
  }
  function hidePreview() {
    $('#preview').hidden = true;
  }

  /* ======================================================= context menus */

  function showMenu(items, x, y, opts = {}) {
    const m = $('#menu');
    m.classList.toggle('sheet', !!U.phone);
    let host = m;
    if (U.phone) {
      m.innerHTML = `<div class="sheet-bg"></div><div class="sheet-body">${opts.head ? `<div class="sheet-left">${opts.head}</div>` : ''}<div class="sheet-items"></div></div>`;
      host = m.querySelector('.sheet-items');
      m.querySelector('.sheet-bg').addEventListener('click', () => (m.hidden = true));
      const close = document.createElement('button');
      close.className = 'mi sheet-close';
      close.textContent = '✕ Close';
      close.addEventListener('click', () => (m.hidden = true));
      host.appendChild(close);
    } else m.innerHTML = opts.head || '';
    for (const it of items) {
      if (!it) continue;
      if (it.sep) {
        host.insertAdjacentHTML('beforeend', '<div class="sep"></div>');
        continue;
      }
      if (it.header) {
        host.insertAdjacentHTML('beforeend', `<div class="mh">${esc(it.header)}</div>`);
        continue;
      }
      if (it.href) {
        host.insertAdjacentHTML('beforeend', `<a class="mi" href="${esc(it.href)}" target="_blank" rel="noopener">${esc(it.label)}</a>`);
        continue;
      }
      if (it.row) {
        const row = document.createElement('div');
        row.className = 'mrow2';
        for (const sub of it.row) {
          const b = document.createElement('button');
          b.className = `mi ${sub.cls || ''}`;
          b.textContent = sub.label;
          b.addEventListener('click', () => {
            m.hidden = true;
            sub.fn();
          });
          row.appendChild(b);
        }
        host.appendChild(row);
        continue;
      }
      const b = document.createElement('button');
      b.className = `mi ${it.disabled ? 'disabled' : ''} ${it.cls || ''}`;
      if (it.icon) b.innerHTML = `${it.icon}<span>${esc(it.label)}</span>`;
      else b.textContent = it.label;
      b.addEventListener('click', (ev) => {
        if (it.expand) {
          ev.stopPropagation();
          const i = items.indexOf(it);
          const more = [{ header: 'Hidden options' }, ...it.expand];
          return showMenu([...items.slice(0, i), ...more, ...items.slice(i + 1)], x, y, opts);
        }
        m.hidden = true;
        it.fn();
      });
      host.appendChild(b);
    }
    m.hidden = false;
    if (U.phone) {
      m.style.left = '';
      m.style.top = '';
      return;
    }
    const r = m.getBoundingClientRect();
    const a = opts.anchor && opts.anchor.isConnected ? opts.anchor.getBoundingClientRect() : null;
    if (a) {
      // snap beside the card: top lined up with the card's top, a small gap to its right (left if there's no room)
      const GAP = 8;
      let left = a.right + GAP;
      if (left + r.width > innerWidth - 4) left = a.left - GAP - r.width;
      m.style.left = `${clamp(left, 4, innerWidth - r.width - 4)}px`;
      m.style.top = `${clamp(a.top, 4, innerHeight - r.height - 4)}px`;
      return;
    }
    m.style.left = `${clamp(x, 4, innerWidth - r.width - 4)}px`;
    m.style.top = `${clamp(y, 4, innerHeight - r.height - 4)}px`;
  }
  function hideMenu(e) {
    if (e && e.target && e.target.closest && e.target.closest('#menu')) return;
    $('#menu').hidden = true;
  }
  document.addEventListener('scroll', (e) => {
    if (!(e.target && e.target.closest && e.target.closest('#menu'))) hideMenu();
  }, true);

  document.addEventListener('contextmenu', (e) => {
    if (U.phone) {
      e.preventDefault();
      return;
    }
    if ($('#game').hidden) return;
    if (e.target.closest('input, textarea')) return;
    const cardElm = e.target.closest('.card[data-id]');
    let items = null;
    if (cardElm) {
      const c = getCard(cardElm.dataset.id);
      if (c) items = cardMenu(c, cardElm.dataset.ctx);
      if (c && c.zone === 'battlefield' && Object.keys(c.counters || {}).length) openCounterPanel(c.id, cardElm);
      if (c && c.pile && cardElm.dataset.ctx === 'bf') showPilePop(c, cardElm);
      else hidePilePop();
    } else if (e.target.closest('[data-pile="library"]')) items = libraryMenu();
    else if (e.target.closest('[data-pile="graveyard"]')) items = zoneBulkMenu('graveyard');
    else if (e.target.closest('[data-pile="exile"]')) items = zoneBulkMenu('exile');
    else if (e.target.closest('#hand')) items = handMenu();
    else if (e.target.closest('.bf')) items = battlefieldMenu(e.target.closest('.bf').dataset.pid);
    if (!items) return;
    e.preventDefault();
    hidePreview();
    showMenu(items, e.clientX, e.clientY, cardElm ? { anchor: cardElm } : {});
  });

  function cardMenu(c, ctx) {
    const items = [];
    const onBf = c.zone === 'battlefield';
    items.push({ header: c.hidden ? 'Face-down card' : c.flipped && c.backName ? c.backName : c.name });
    if (c.zone === 'stack') {
      items.push({ key: 'resolve', label: '✓ Resolves', cls: 'go', fn: () => resolveStack(c, true) });
      items.push({ key: 'noresolve', label: "✗ Doesn't resolve (to graveyard)", cls: 'stop', fn: () => resolveStack(c, false) });
    }
    if (ctx === 'hand' && U.phone) {
      items.push({ key: 'play', label: isLandCard(c) ? 'Play land' : 'Cast (to the stack)', cls: 'go', fn: () => playFromHand(c, 'auto') });
      if (!isLandCard(c)) items.push({ key: 'playbf', label: 'Put straight onto the battlefield', fn: () => playFromHand(c, 'battlefield') });
    }
    if (onBf) {
      if (!c.pile) items.push({ key: 'tap', label: c.tapped ? 'Untap  (T)' : 'Tap  (T)', fn: () => act({ type: 'tap', cardId: c.id }) });
      items.push({ key: 'counters', label: 'Counters…', fn: () => countersDialog(c.id) });
      items.push({ key: 'pt', label: 'Power/toughness bonus…', fn: () => ptDialog(c) });
      if (c.backImg) items.push({ key: 'flip', label: 'Transform / flip  (F)', fn: () => act({ type: 'flip', cardId: c.id }) });
      items.push({ key: 'facedown', label: c.faceDown ? 'Turn face up' : 'Turn face down', fn: () => act({ type: 'faceDown', cardId: c.id }) });
      if (c.attachedTo) items.push({ key: 'attach', label: 'Unattach', fn: () => act({ type: 'unattach', cardId: c.id }) });
      else items.push({ key: 'attach', label: 'Attach to…', fn: () => startAttach(c) });
      items.push({ key: 'note', label: c.note ? 'Edit note…' : 'Add note…', fn: () => noteDialog(c) });
      if (!c.hidden) {
        const ctxState = pileCtx;
        items.push({ key: 'copies', label: 'Create token copies…', fn: () => copiesDialog(c, ctxState) });
      }
      if (c.pile) {
        const ctxState = pileCtx || 'able';
        items.splice(1, 0, { header: `Pile of ${c.pile.able + c.pile.tapped + c.pile.sick}: ${c.pile.able} able · ${c.pile.tapped} tapped · ${c.pile.sick} can't tap` });
        if (U.phone) items.push({ key: 'pilemove', label: 'Move between groups…', fn: () => pileMoveDialog(c, ctxState) });
        if (U.phone) items.push({
          key: 'piletap',
          label: 'Tap X…',
          fn: async () => {
            const n = await askNumber(`Tap how many ${c.name}?`, 1);
            if (n) act({ type: 'tap', cardId: c.id, tapped: true, n });
          },
        });
        items.push({ key: 'pilesplit', label: 'Take one out of the pile', fn: () => act({ type: 'pileSplit', cardId: c.id, from: ctxState, n: 1 }) });
      } else if (c.isToken && !c.hidden) items.push({ key: 'makepile', label: 'Make pile (gathers identical tokens)', fn: () => act({ type: 'makePile', cardId: c.id }) });
      if (U.phone)
        for (const p of S.players)
          if (p.id !== c.zp) items.push({ key: 'control', label: `Give control to ${p.name}`, fn: () => act({ type: 'move', cardId: c.id, to: 'battlefield', playerId: p.id }) });
    } else if (c.backImg && !c.hidden && c.zone !== 'library') {
      items.push({ key: 'flip', label: 'Transform / flip', fn: () => act({ type: 'flip', cardId: c.id }) });
    }
    if (!c.hidden && c.zone !== 'library') items.push({ key: 'effects', label: 'Effects…', fn: () => effectsDialog(c) });
    if (!c.hidden && c.zone !== 'library') items.push({ key: 'editinfo', label: 'Edit card info…', fn: () => editCardDialog(c) });
    if (['battlefield', 'stack', 'reveal'].includes(c.zone))
      items.splice(1, 0, { key: 'highlight', label: (c.hl || []).includes(S.you) ? `Remove highlight${U.phone ? '' : '  (middle-click)'}` : `Highlight${U.phone ? '' : '  (middle-click)'}`, fn: () => act({ type: 'highlight', cardId: c.id }) });
    if (!c.hidden && !c.isToken && window.MTGDecks) items.push({ key: 'collection', label: 'Add to my collection', fn: () => window.MTGDecks.addToCollection(c) });
    if (c.isToken && !c.hidden) {
      items.push({ key: 'tokenpic', label: 'Upload a picture…', fn: () => uploadTokenPicture(c) });
      if (c.img && c.img.startsWith('data:')) items.push({ key: 'tokenpic', label: 'Remove uploaded picture', fn: () => act({ type: 'setTokenImage', cardId: c.id, upload: null }) });
    }
    if (c.isCommander && !c.hidden) items.push({ key: 'tax', label: `Edit commander tax ({${(c.castCount || 0) * 2}})…`, fn: () => taxDialog(c) });
    if (c.tokens && c.tokens.length) {
      items.push({ sep: true });
      for (const t of c.tokens.slice(0, 6)) items.push({ key: 'related', label: `Create token: ${t.name}`, fn: () => createRelatedToken(t) });
    }
    items.push({ sep: true });
    items.push({ header: 'Move to' });
    const mv = (label, to, extra = {}) => ({ key: `mv_${label}`, label, fn: () => act({ type: 'move', cardId: c.id, to, ...extra }) });
    // On a computer you drag cards to the battlefield, hand, stack, graveyard, exile and library,
    // so only the moves dragging can't do are listed. Phones keep the full list.
    const full = U.phone || c.zone === 'reveal';
    if (!onBf && full) items.push(mv('Battlefield', 'battlefield', { playerId: S.you }));
    if (ctx === 'hand') items.push(mv('Battlefield face down', 'battlefield', { playerId: S.you, faceDown: true }));
    if (c.zone !== 'stack' && full) items.push(mv('Stack', 'stack'));
    if (c.zone !== 'hand' && full) items.push(mv("Owner's hand", 'hand'));
    if (c.zone !== 'graveyard' && full) items.push(mv('Graveyard', 'graveyard'));
    if (c.zone !== 'exile' && full) items.push(mv('Exile', 'exile'));
    if (c.zone !== 'exile') items.push(mv('Exile face down', 'exile', { faceDown: true }));
    if (full) items.push(mv('Top of library', 'library', { pos: 'top' }));
    items.push(mv('Bottom of library', 'library', { pos: 'bottom' }));
    if (c.zone !== 'command' && (c.isCommander || S.format === 'commander')) items.push(mv('Command zone', 'command'));
    if (!c.hidden) {
      items.push({ sep: true });
      items.push({ key: 'scryfall', label: 'Open on Scryfall ↗', href: scryfallUrl(c) });
    }
    return arrangeMenu(items);
  }

  /* ------------------------------------------- your card menu: order + hidden */

  const MENU_KEY = 'mtgtt.menuPrefs';
  /** Every option the card menu can show (for the "Card menu" settings). */
  const MENU_CATALOG = [
    ['Actions', [
      ['tap', 'Tap / untap'], ['highlight', 'Highlight'], ['counters', 'Counters…'], ['pt', 'Power/toughness bonus…'], ['flip', 'Transform / flip'],
      ['facedown', 'Turn face down / up'], ['attach', 'Attach / unattach'], ['note', 'Add / edit note'], ['copies', 'Create token copies…'],
      ['makepile', 'Make pile'], ['pilesplit', 'Take one out of the pile'], ['effects', 'Effects…'], ['editinfo', 'Edit card info…'],
      ['collection', 'Add to my collection'], ['tokenpic', 'Token picture'], ['tax', 'Edit commander tax…'], ['related', 'Create related token'],
      ['resolve', 'Resolves (stack)'], ['noresolve', "Doesn't resolve (stack)"], ['play', 'Play / cast (phone hand)'], ['playbf', 'Straight onto the battlefield (phone)'],
      ['control', 'Give control (phone)'], ['scryfall', 'Open on Scryfall'],
    ]],
    ['Move to', [
      ['mv_Battlefield', 'Battlefield'], ['mv_Battlefield face down', 'Battlefield face down'], ['mv_Stack', 'Stack'], ["mv_Owner's hand", "Owner's hand"],
      ['mv_Graveyard', 'Graveyard'], ['mv_Exile', 'Exile'], ['mv_Exile face down', 'Exile face down'], ['mv_Top of library', 'Top of library'],
      ['mv_Bottom of library', 'Bottom of library'], ['mv_Command zone', 'Command zone'],
    ]],
  ];
  const menuPrefs = () => ({ order: [], hidden: [], ...(Store.get(MENU_KEY) || {}) });

  /** Put menu options in your order; hidden ones go under "Hidden options" at the bottom. */
  function arrangeMenu(items) {
    const pref = menuPrefs();
    if (!pref.order.length && !pref.hidden.length) return items;
    const rank = (it, i) => {
      const k = it.key ? pref.order.indexOf(it.key) : -1;
      return k >= 0 ? k : 1000 + i;
    };
    const out = [];
    const hidden = [];
    let sec = [];
    const flush = () => {
      sec
        .map((it, i) => [it, rank(it, i)])
        .sort((a, b) => a[1] - b[1])
        .forEach(([it]) => out.push(it));
      sec = [];
    };
    items.forEach((it, idx) => {
      if (!it) return;
      if (idx === 0 || it.header || it.sep) {
        flush();
        out.push(it);
      } else if (it.key && pref.hidden.includes(it.key)) hidden.push(it);
      else sec.push(it);
    });
    flush();
    // tidy: no empty sections
    const tidy = out.filter((it, i) => {
      if (i === 0) return true;
      const next = out[i + 1];
      if (it.header && (!next || next.header || next.sep)) return false;
      if (it.sep && (!next || next.sep)) return false;
      return true;
    });
    if (hidden.length) tidy.push({ sep: true }, { label: `Hidden options (${hidden.length}) ▸`, cls: 'hidden-opts', expand: hidden });
    return tidy;
  }

  async function editCardDialog(c) {
    const back = c.flipped && c.backName;
    const name = back ? c.backName : c.name;
    const tl = (back ? c.backTypeLine : c.typeLine) || '';
    const pt = (back ? c.backPt : c.pt) || '';
    const oracle = (back ? c.backOracle : c.oracle) || '';
    const { value, root } = await dialog({
      title: 'Edit card info',
      wide: true,
      body: `<p class="muted small" style="margin:0">For when the game changes a card: a new base power/toughness, new creature types, and so on. Only this copy changes.</p>
        <label class="form">Name <input id="ec-name" value="${esc(name)}"></label>
        <label class="form">Type line <input id="ec-type" value="${esc(tl)}" placeholder="e.g. Creature — Elf Druid"></label>
        <div class="row gap"><label class="form" style="flex:1">Base power/toughness <input id="ec-pt" value="${esc(pt)}" placeholder="e.g. 2/3"></label>
          <label class="form" style="flex:1">Loyalty <input id="ec-loy" value="${esc(c.loyalty || '')}" placeholder="planeswalkers"></label></div>
        <label class="form">Rules text <textarea id="ec-text" rows="5">${esc(oracle)}</textarea></label>
        ${isLandCard(c) ? '' : `<label class="form">Clicking this card (all copies, saved with your deck)
          <select id="ec-click"><option value="" ${c.clickTap ? '' : 'selected'}>Opens its menu, hold to tap (when hold-to-tap is on)</option>
          <option value="tap" ${c.clickTap ? 'selected' : ''}>Taps it, right-click for the menu (e.g. Sol Ring)</option></select></label>`}`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', primary: true }],
    });
    if (value !== 'ok') return;
    act({
      type: 'editCard',
      cardId: c.id,
      name: root.querySelector('#ec-name').value,
      typeLine: root.querySelector('#ec-type').value,
      pt: root.querySelector('#ec-pt').value,
      loyalty: root.querySelector('#ec-loy').value,
      oracle: root.querySelector('#ec-text').value,
      ...(root.querySelector('#ec-click') ? { clickTap: root.querySelector('#ec-click').value === 'tap' } : {}),
    });
    const ck = root.querySelector('#ec-click');
    if (ck && c.owner === S.you) setSavedClickTap(c.name, ck.value === 'tap');
  }
  /** Remember "click taps" for a card in your saved decks. */
  function setSavedClickTap(name, on) {
    const list = savedDecks();
    let ch = false;
    for (const d of list)
      for (const t of d.cards || [])
        if (t.name === name && !!t.clickTap !== on) {
          t.clickTap = on;
          ch = true;
        }
    if (ch) saveDecks(list);
  }

  async function rngDialog() {
    const last = Store.get('mtgtt.rng') || { min: 1, max: 6 };
    const { value, root } = await dialog({
      title: 'Random number',
      body: `<div class="row gap"><label class="form">Min <input id="rng-min" type="number" value="${last.min}" style="width:90px"></label>
        <label class="form">Max <input id="rng-max" type="number" value="${last.max}" style="width:90px"></label></div>
        <div class="row gap">${[[1, 4], [1, 6], [1, 8], [1, 10], [1, 12], [1, 100]].map(([a, b]) => `<button class="btn small" data-rq="${a},${b}">d${b}</button>`).join('')}</div>`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Roll', value: 'ok', primary: true }],
      onMount(r) {
        r.addEventListener('click', (e) => {
          const b = e.target.closest('[data-rq]');
          if (!b) return;
          const [a, m] = b.dataset.rq.split(',');
          r.querySelector('#rng-min').value = a;
          r.querySelector('#rng-max').value = m;
        });
      },
    });
    if (value !== 'ok') return;
    const min = Number.parseInt(root.querySelector('#rng-min').value, 10);
    const max = Number.parseInt(root.querySelector('#rng-max').value, 10);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return toast('Enter a min and a max.', 'error');
    Store.set('mtgtt.rng', { min, max });
    if (U.phone && window.MTGPhone && window.MTGPhone.showMine) window.MTGPhone.showMine();
    act({ type: 'rng', min, max, hint: viewCenter(S.you) || undefined });
  }

  async function taxDialog(c) {
    const n = await askNumber(`How many times has ${c.name} been cast from the command zone? (tax is 2 per cast)`, c.castCount || 0);
    if (n !== null && n !== undefined && n !== false) act({ type: 'setCastCount', cardId: c.id, count: n });
  }

  function libraryMenu() {
    const m = me();
    const ask = (title, def, fn) => async () => {
      const n = await askNumber(title, def);
      if (n) fn(n);
    };
    return [
      { header: `Your library (${m ? m.libraryCount : 0}) · double-click to draw` },
      { row: [{ label: 'Draw', fn: () => act({ type: 'draw', n: 1 }) }, { label: 'Draw X…', cls: 'x', fn: ask('Draw how many?', 2, (n) => act({ type: 'draw', n })) }] },
      { row: [{ label: 'Mill', fn: () => act({ type: 'mill', n: 1 }) }, { label: 'Mill X…', cls: 'x', fn: ask('Mill how many?', 2, (n) => act({ type: 'mill', n })) }] },
      { row: [{ label: 'Peek', fn: () => openViewer(S.you, 'library', 1) }, { label: 'Peek X…', cls: 'x', fn: ask('Look at how many cards from the top?', 3, (n) => openViewer(S.you, 'library', n)) }] },
      { row: [{ label: 'Reveal', fn: () => act({ type: 'revealX', n: 1 }) }, { label: 'Reveal X…', cls: 'x', fn: ask('Reveal how many cards from the top?', 3, (n) => act({ type: 'revealX', n })) }] },
      { label: 'Reveal until…', fn: revealDialog },
      { label: 'Search…', fn: () => openViewer(S.you, 'library') },
      { label: 'Shuffle', fn: () => act({ type: 'shuffle' }) },
      { sep: true },
      { label: 'Exile top card', fn: () => act({ type: 'exileTop', n: 1 }) },
      { label: 'Exile top card face down', fn: () => act({ type: 'exileTop', n: 1, faceDown: true }) },
      { label: m && m.revealTop ? 'Stop revealing top card' : 'Play with top card revealed', fn: () => act({ type: 'revealTop' }) },
      {
        label: 'Shuffle hand in & draw 7',
        fn: async () => {
          if (await confirmBox('Shuffle hand in and draw 7?', 'Your hand is shuffled into your library and you draw a new 7.', 'Do it')) act({ type: 'mulligan' });
        },
      },
    ];
  }

  /** Single click = menu, double click = draw (the first click waits a moment to tell them apart). */
  let libClickTimer = null;
  function libraryClick(x, y) {
    if (libClickTimer) {
      clearTimeout(libClickTimer);
      libClickTimer = null;
      return act({ type: 'draw', n: 1 });
    }
    libClickTimer = setTimeout(() => {
      libClickTimer = null;
      showMenu(libraryMenu(), x, y);
    }, 260);
  }

  async function revealDialog() {
    const { value, root } = await dialog({
      title: 'Reveal until…',
      body: `<p class="muted small" style="margin:0">Cards are revealed from the top of your library, one at a time, until one matches everything you set. Everyone sees them.</p>
        <label class="form">Card type or word <input id="rv-type" placeholder="e.g. creature, land, Dragon, Equipment"></label>
        <label class="form">Colour <select id="rv-color"><option value="">any</option>${['W', 'U', 'B', 'R', 'G', 'C', 'M']
          .map((c) => `<option value="${c}">${{ W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colorless', M: 'multicolored' }[c]}</option>`)
          .join('')}</select></label>
        <label class="form">Mana value <span class="row gap"><select id="rv-op"><option value="">any</option><option value="<">less than</option><option value="<=">at most</option><option value="=">exactly</option><option value=">=">at least</option></select>
          <input id="rv-mv" type="number" min="0" value="3" style="width:80px"></span></label>
        <div class="sect-title">Skip past</div>
        <label class="row gap"><input type="checkbox" id="rv-nonland"> Lands (stop at a nonland card)</label>
        <label class="form">Anything with this word in its name or type <input id="rv-ex" placeholder="e.g. Equipment"></label>
        <p class="muted small" style="margin:0">Cascade: skip lands, mana value less than X. Discover N: skip lands, mana value at most N. Then choose "bottom in a random order" for the rest.</p>`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Reveal', value: 'ok', primary: true }],
    });
    if (value !== 'ok') return;
    act({
      type: 'revealUntil',
      typeWord: root.querySelector('#rv-type').value.trim(),
      color: root.querySelector('#rv-color').value,
      mvOp: root.querySelector('#rv-op').value,
      mv: Number(root.querySelector('#rv-mv').value) || 0,
      nonland: root.querySelector('#rv-nonland').checked,
      exclude: root.querySelector('#rv-ex').value.trim(),
    });
  }

  /** Everyone sees revealed cards; the revealer chooses where they go. */
  function renderReveal() {
    let box = $('#reveal');
    const rv = S.reveal;
    if (!rv) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = document.createElement('div');
      box.id = 'reveal';
      box.className = 'reveal';
      document.body.appendChild(box);
      box.addEventListener('click', (e) => {
        const ce = e.target.closest('.card[data-id]');
        if (ce && S.reveal && S.reveal.pid === S.you) {
          const c = getCard(ce.dataset.id);
          if (c) return showMenu(cardMenu(c, 'reveal'), e.clientX, e.clientY, { anchor: ce });
        }
        const b = e.target.closest('[data-rv]');
        if (b) b.parentElement.querySelectorAll('[data-rv]').forEach((x) => x.classList.toggle('on', x === b));
        if (e.target.closest('.rv-go')) {
          const f = box.querySelector('[data-grp="found"] .on');
          const r = box.querySelector('[data-grp="rest"] .on');
          act({ type: 'resolveReveal', found: f ? f.dataset.rv : 'hand', rest: r ? r.dataset.rv : 'bottom' });
        }
      });
    }
    const who = playerById(rv.pid);
    const mine = rv.pid === S.you;
    const key = `${rv.ids.join()}|${mine}`;
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    const isX = rv.kind === 'x';
    box.innerHTML = `<div class="rv-head"><b>${esc(who ? (mine ? 'You' : who.name) : '?')} ${isX ? `revealed the top ${rv.ids.length} card${rv.ids.length === 1 ? '' : 's'}` : `revealed until ${esc(rv.crit)}`}</b>
        <span class="muted">${isX ? '' : rv.found ? 'Found one!' : 'Nothing matched.'}</span></div>
      <div class="rv-cards">${rv.ids.map((id) => `<div class="rv-card ${id === rv.found ? 'found' : ''}">${cardHTML(S.cards[id], 'reveal')}</div>`).join('')}</div>
      ${
        mine
          ? `<div class="rv-choose">${rv.found ? '<div class="grp" data-grp="found"><span>Found card →</span><button class="btn small on" data-rv="hand">Hand</button><button class="btn small" data-rv="battlefield">Battlefield</button><button class="btn small" data-rv="top">Top of library</button></div>' : ''}
            <div class="grp" data-grp="rest"><span>${isX ? 'They go →' : 'The rest →'}</span>${isX ? '<button class="btn small on" data-rv="top">Back on top</button><button class="btn small" data-rv="hand">Hand</button>' : ''}<button class="btn small ${isX ? '' : 'on'}" data-rv="bottom">Bottom (random order)</button><button class="btn small" data-rv="graveyard">Graveyard</button><button class="btn small" data-rv="exile">Exile</button></div>
            <button class="btn primary rv-go">Done</button><span class="muted small">Click a card to move just that one.</span></div>`
          : `<div class="muted small">Waiting for ${esc(who ? who.name : '?')} to decide where they go…</div>`
      }`;
  }

  /** A little riffle on a library whenever its owner shuffles. */
  const shuffleSeen = {};
  function animateShuffles() {
    for (const p of S.players) {
      const seq = p.shuffleSeq || 0;
      if (shuffleSeen[p.id] === undefined || firstState) {
        shuffleSeen[p.id] = seq;
        continue;
      }
      if (seq === shuffleSeen[p.id]) continue;
      shuffleSeen[p.id] = seq;
      const els = $$(`[data-lib="${p.id}"]`);
      for (const el of els) {
        el.classList.remove('shuffling');
        void el.offsetWidth;
        el.classList.add('shuffling');
        setTimeout(() => el.classList.remove('shuffling'), 900);
      }
    }
  }

  function zoneBulkMenu(zone) {
    return [
      { header: `Your ${zone}` },
      { label: 'View / search', fn: () => openViewer(S.you, zone) },
      { label: 'Shuffle all into library', fn: () => act({ type: 'moveZone', from: zone, to: 'library' }) },
      zone === 'graveyard' ? { label: 'Exile all', fn: () => act({ type: 'moveZone', from: zone, to: 'exile' }) } : null,
      { label: 'Return all to hand', fn: () => act({ type: 'moveZone', from: zone, to: 'hand' }) },
    ];
  }

  function handMenu() {
    const m = me();
    return [
      { header: 'Your hand' },
      { label: m && m.handRevealed ? 'Hide hand' : 'Reveal hand to everyone', fn: () => act({ type: 'revealHand' }) },
      { label: 'Discard whole hand', fn: () => act({ type: 'moveZone', from: 'hand', to: 'graveyard' }) },
      { label: 'Shuffle hand into library', fn: () => act({ type: 'moveZone', from: 'hand', to: 'library' }) },
    ];
  }

  function battlefieldMenu(pid) {
    const p = playerById(pid);
    return [
      { header: pid === S.you ? 'Your battlefield' : `${p ? p.name : ''}'s battlefield` },
      { label: 'Untap all', fn: () => act({ type: 'untapAll', playerId: pid }) },
      { label: 'Create token…', fn: () => tokenDialog(pid) },
      pid === S.you ? { label: 'Drop a d20 here', fn: () => act({ type: 'placeDie' }) } : null,
      { label: 'Fit to screen', fn: () => fitView(pid) },
    ];
  }

  /* ============================================================ dialogs */

  async function createRelatedToken(t) {
    let tpl = { name: t.name, scryfallId: t.scryfallId };
    try {
      if (t.scryfallId) tpl = await I.getCard(t.scryfallId);
    } catch {
      /* use name + id only */
    }
    act({ type: 'createToken', ...tpl, count: 1 });
  }

  const QUICK_COUNTERS = ['+1/+1', '-1/-1', 'charge', 'loyalty', 'shield', 'stun', 'lore', 'time', 'oil', 'fire', 'finality'];

  /** Edit a permanent's counters. Nothing is logged until you press Save; ✕ discards. */
  function openCounterPanel(cardId, anchor) {
    const c = getCard(cardId);
    if (!c) return;
    closeCounterPanel();
    const draft = { ...(c.counters || {}) };
    const box = document.createElement('div');
    box.className = 'cpanel';
    box.id = 'cpanel';
    box.innerHTML = `<div class="cp-head"><b>Counters</b><span class="muted small">${esc(c.faceDown ? 'face-down card' : c.name)}</span><button class="cp-x" title="Close without saving">✕</button></div>
      <div class="cp-rows"></div>
      <div class="quick cp-quick">${QUICK_COUNTERS.map((q) => `<button class="btn tiny" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <div class="row gap"><input class="cp-custom" placeholder="Other counter (e.g. fire)" maxlength="20" data-noenter="1" style="flex:1;min-width:0"><button class="btn small cp-add">Add</button></div>
      <button class="btn primary cp-save">Save</button>`;
    document.body.appendChild(box);
    const draw = () => {
      const keys = Object.keys(draft);
      box.querySelector('.cp-rows').innerHTML = keys.length
        ? keys
            .map(
              (k) => `<div class="cp-row"><span class="nm">${esc(k)}</span><button class="btn tiny" data-k="${esc(k)}" data-d="-1">−</button>
                <input type="number" inputmode="numeric" data-in="${esc(k)}" value="${draft[k]}"><button class="btn tiny" data-k="${esc(k)}" data-d="1">+</button></div>`,
            )
            .join('')
        : '<p class="muted small" style="margin:0">No counters. Add some below.</p>';
    };
    draw();
    box.addEventListener('input', (e) => {
      const k = e.target.dataset.in;
      if (k != null) draft[k] = Number.parseInt(e.target.value, 10) || 0;
    });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.classList.contains('cp-x')) return closeCounterPanel();
      if (b.classList.contains('cp-save')) {
        act({ type: 'setCounters', cardId, counters: draft });
        return closeCounterPanel();
      }
      if (b.dataset.k) {
        draft[b.dataset.k] = Math.max(0, (draft[b.dataset.k] || 0) + Number(b.dataset.d));
        draw();
      }
      const add = (name) => {
        if (!name) return;
        draft[name] = (draft[name] || 0) + 1;
        draw();
      };
      if (b.dataset.q) add(b.dataset.q);
      if (b.classList.contains('cp-add')) {
        add(box.querySelector('.cp-custom').value.trim());
        box.querySelector('.cp-custom').value = '';
      }
    });
    // place it to the left of the card (or the right if there's no room)
    const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
    const w = box.getBoundingClientRect().width;
    const h = box.getBoundingClientRect().height;
    if (U.phone || !r) {
      box.classList.add('centered');
    } else {
      let left = r.left - w - 8;
      if (left < 6) left = Math.min(innerWidth - w - 6, r.right + 8);
      box.style.left = `${left}px`;
      box.style.top = `${clamp(r.top, 4, innerHeight - h - 6)}px`;
    }
  }
  function closeCounterPanel() {
    const old = $('#cpanel');
    if (old) old.remove();
  }

  function countersDialog(cardId) {
    const el = $(`.card[data-id="${cardId}"]`);
    return openCounterPanel(cardId, el);
  }

  function oldCountersDialog(cardId) {
    const QUICK = ['+1/+1', '-1/-1', 'charge', 'loyalty', 'shield', 'stun', 'lore', 'time', 'oil', 'finality', 'flying', 'deathtouch'];
    dialog({
      title: 'Counters',
      body: `<div id="ctr-list"></div>
        <div class="sect-title">Add a counter</div>
        <div class="quick">${QUICK.map((q) => `<button class="btn small" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <div class="row gap"><input id="ctr-custom" placeholder="Other counter name" maxlength="20" style="flex:1" data-noenter="1"><button class="btn" id="ctr-add">Add</button></div>
        <p class="muted small" style="margin:0">+1/+1 and -1/-1 counters cancel each other out.</p>`,
      buttons: [{ label: 'Done', value: null, primary: true }],
      onMount(root) {
        const draw = () => {
          const c = getCard(cardId);
          if (!c) return;
          const entries = Object.entries(c.counters || {});
          root.querySelector('#ctr-list').innerHTML = entries.length
            ? `<div class="counter-grid">${entries
                .map(
                  ([k, v]) =>
                    `<span>${esc(counterLabel(k, v))}</span><button class="btn tiny" data-k="${esc(k)}" data-d="-1">−</button><b>${v}</b><button class="btn tiny" data-k="${esc(k)}" data-d="1">+</button>`,
                )
                .join('')}</div>`
            : '<p class="muted" style="margin:0">No counters yet.</p>';
        };
        draw();
        const bump = async (name, delta) => {
          await act({ type: 'cardCounter', cardId, name, delta });
          setTimeout(draw, 60);
        };
        renderHooks.push(function hook() {
          if (!document.body.contains(root)) renderHooks.splice(renderHooks.indexOf(hook), 1);
          else draw();
        });
        root.addEventListener('click', (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.dataset.q) bump(b.dataset.q, 1);
          else if (b.dataset.k) bump(b.dataset.k, Number(b.dataset.d));
          else if (b.id === 'ctr-add') {
            const v = root.querySelector('#ctr-custom').value.trim();
            if (v) bump(v, 1);
          }
        });
      },
    });
  }

  async function ptDialog(c) {
    const cur = c.ptMod || { p: 0, t: 0 };
    const { value, root } = await dialog({
      title: `Power/toughness bonus: ${c.name}`,
      body: `<p class="muted small" style="margin:0">For boosts that aren't counters or saved effects (e.g. an equipment you haven't set up, or "+2/+2 until end of turn"). Type 0 and 0 to clear it.</p>
        <div class="row gap pt-inputs"><label>Power <input type="number" inputmode="numeric" id="pt-p" value="${cur.p}"></label><span class="slash">/</span><label>Toughness <input type="number" inputmode="numeric" id="pt-t" value="${cur.t}"></label></div>`,
      buttons: [{ label: 'Clear', value: 'clear' }, { label: 'Cancel', value: null }, { label: 'Save', value: 'ok', primary: true }],
    });
    if (value === 'clear') return act({ type: 'setPtMod', cardId: c.id, p: 0, t: 0 });
    if (value !== 'ok') return;
    act({ type: 'setPtMod', cardId: c.id, p: Number(root.querySelector('#pt-p').value) || 0, t: Number(root.querySelector('#pt-t').value) || 0 });
  }

  async function noteDialog(c) {
    const t = await askText('Note on card', c.note || '', 'e.g. attacking, monstrous, chosen: Dragons', 'Leave empty to remove the note');
    if (t !== null) act({ type: 'note', cardId: c.id, text: t });
  }

  /* ---------------------------------------------------- effect builder */

  const KIND_LABEL = {
    pt: 'Get +X/+Y',
    forEach: 'Get +X/+Y for each…',
    etb: 'Enter with extra counters / a type',
    keyword: 'Have a keyword (hexproof, flying…)',
    type: 'Are a type too',
    becomeCreature: 'This becomes a creature (Spacecraft station)',
    reminder: 'Reminder of an ability (shown on the card)',
  };
  const OP_OPTS = [['', 'any'], ['<=', 'at most'], ['=', 'exactly'], ['>=', 'at least']];
  const EF_FIELDS = ['of', 'ctrMin', 'ctrName', 'text', 'who', 'filter', 'p', 't', 'count', 'where', 'other', 'shares', 'n', 'nFrom', 'counter', 'keyword', 'typeAdd', 'color', 'mvOp', 'mv',
    'kw', 'pOp', 'pN', 'tOp', 'tN', 'ckw', 'cpOp', 'cpN', 'ctOp', 'ctN'];

  function effectFormHTML(e) {
    const who = (v) => `<select data-f="who">${[
      ['self', 'This card'],
      ['attached', 'The permanent it is attached to'],
      ['yours', 'Ones you control'],
      ['yoursOther', 'Other ones you control'],
      ['opponents', 'Ones your opponents control'],
      ['all', 'All of them, anyone\'s'],
    ]
      .map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`)
      .join('')}</select>`;
    const filter = `<input data-f="filter" placeholder="Only this type (optional), e.g. Dragon" value="${esc(e.filter || '')}">`;
    const pt = `<span class="row gap"><input data-f="p" type="number" value="${e.p || 0}" style="width:70px"> / <input data-f="t" type="number" value="${e.t || 0}" style="width:70px"></span>`;
    const opSel = (f, v) => `<select data-f="${f}">${OP_OPTS.map(([k, l]) => `<option value="${k}" ${(v || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    /** keyword + power/toughness filters; pre '' = who gets it, 'c' = what is counted */
    const stats = (pre, title) => `<details class="ef-more" ${e[`${pre}kw`] || e[`${pre}pOp`] || e[`${pre}tOp`] ? 'open' : ''}><summary>${title}</summary>
      <div class="row gap ef-extra">
        <label class="form">With keyword <input data-f="${pre}kw" value="${esc(e[`${pre}kw`] || '')}" placeholder="e.g. flying" style="width:120px"></label>
        <label class="form">Power <span class="row gap">${opSel(`${pre}pOp`, e[`${pre}pOp`])}<input data-f="${pre}pN" type="number" value="${e[`${pre}pN`] != null ? e[`${pre}pN`] : 2}" style="width:58px"></span></label>
        <label class="form">Toughness <span class="row gap">${opSel(`${pre}tOp`, e[`${pre}tOp`])}<input data-f="${pre}tN" type="number" value="${e[`${pre}tN`] != null ? e[`${pre}tN`] : 2}" style="width:58px"></span></label>
      </div><p class="muted small" style="margin:0">Power/toughness here is the card's own, plus counters and bonuses (not other effects).</p></details>`;
    let body = `<label class="form">Kind <select data-f="kind">${Object.entries(KIND_LABEL)
      .map(([k, l]) => `<option value="${k}" ${e.kind === k ? 'selected' : ''}>${l}</option>`)
      .join('')}</select></label>`;
    const extra = `<div class="row gap ef-extra"><label class="form">Colour <select data-f="color"><option value="">any</option>${['W', 'U', 'B', 'R', 'G', 'C', 'M']
      .map((c) => `<option value="${c}" ${e.color === c ? 'selected' : ''}>${{ W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colorless', M: 'multicolored' }[c]}</option>`)
      .join('')}</select></label>
      <label class="form">Mana value <span class="row gap"><select data-f="mvOp"><option value="">any</option>${[['<=', 'at most'], ['=', 'exactly'], ['>=', 'at least']]
        .map(([k, l]) => `<option value="${k}" ${e.mvOp === k ? 'selected' : ''}>${l}</option>`)
        .join('')}</select><input data-f="mv" type="number" min="0" value="${e.mv != null ? e.mv : 3}" style="width:64px"></span></label></div>`;
    const ofSel = `<select data-f="of">${[['creature', 'Creatures'], ['permanent', 'Any permanents'], ['artifact', 'Artifacts'], ['enchantment', 'Enchantments'], ['land', 'Lands'], ['planeswalker', 'Planeswalkers'], ['battle', 'Battles']]
      .map(([k, l]) => `<option value="${k}" ${(e.of || 'creature') === k ? 'selected' : ''}>${l}</option>`)
      .join('')}</select>`;
    const whoBlock = `<div class="row gap"><label class="form">Who ${who(e.who)}</label><label class="form">Which ${ofSel}</label></div><label class="form">Type filter ${filter}</label>`;
    if (e.kind === 'pt') body += `${whoBlock}${extra}${stats('', 'Only ones with a keyword / power / toughness…')}<label class="form">Get +X / +Y ${pt}</label>`;
    if (e.kind === 'forEach')
      body += `${whoBlock}${stats('', 'Only ones with a keyword / power / toughness…')}
        <label class="form">Get +X / +Y ${pt}</label>
        <div class="sect-title">For each…</div>
        <label class="form">Type <input data-f="count" value="${esc(e.count || 'artifact')}" placeholder="artifact, creature, land, Elf…"></label>
        <label class="form">… <select data-f="where">${[
          ['you', 'you control'],
          ['opp', 'your opponents control'],
          ['all', 'on the battlefield'],
          ['yourGraveyard', 'in your graveyard'],
          ['thisCounters', 'counter on THIS card (type = counter name, or "any")'],
        ]
          .map(([k, l]) => `<option value="${k}" ${e.where === k ? 'selected' : ''}>${l}</option>`)
          .join('')}</select></label>
        <label class="row gap"><input type="checkbox" data-f="other" ${e.other ? 'checked' : ''}> "each other…" (don't count the creature getting the bonus)</label>
        <label class="row gap"><input type="checkbox" data-f="shares" ${e.shares ? 'checked' : ''}> only ones that share a creature type with it (Coat of Arms)</label>
        ${extra}${stats('c', 'Only count ones with a keyword / power / toughness…')}`;
    if (e.kind === 'etb')
      body += `${whoBlock}${extra}${stats('', 'Only ones with a keyword / power / toughness…')}
        <label class="form">Enter with <span class="row gap"><select data-f="nFrom"><option value="" ${e.nFrom ? '' : 'selected'}>this many</option><option value="power" ${e.nFrom === 'power' ? 'selected' : ''}>X = this card's power</option></select>
          <input data-f="n" type="number" min="0" value="${e.n != null ? e.n : 1}" style="width:64px" ${e.nFrom === 'power' ? 'hidden' : ''}> extra <input data-f="counter" value="${esc(e.counter || '+1/+1')}" style="width:100px"> counter(s)</span></label>
        <label class="form">…and become this type too (optional) <input data-f="typeAdd" value="${esc(e.typeAdd || '')}" placeholder="e.g. Mutant"></label>`;
    if (e.kind === 'keyword')
      body += `${whoBlock}${extra}${stats('', 'Only ones with a keyword / power / toughness…')}<label class="form">Have <input data-f="keyword" value="${esc(e.keyword || '')}" placeholder="Flying, Trample, Haste…"></label>`;
    if (e.kind === 'type')
      body += `${whoBlock}${extra}${stats('', 'Only ones with a keyword / power / toughness…')}<label class="form">Are also a <input data-f="typeAdd" value="${esc(e.typeAdd || '')}" placeholder="e.g. Zombie, Elf"></label>`;
    if (e.kind === 'becomeCreature')
      body += `<label class="form">Base power / toughness ${pt}</label>
        <p class="muted small" style="margin:0">Set the counters needed below (e.g. 8 charge counters for STATION 8+). Add a separate "keyword" effect with the same condition for its flying etc.</p>`;
    if (e.kind === 'reminder')
      body += `<label class="form">Ability text <textarea data-f="text" rows="3" placeholder="e.g. At the beginning of combat on your turn, put a +1/+1 counter on up to one other target artifact.">${esc(e.text || '')}</textarea></label>
        <p class="muted small" style="margin:0">Shown on the card (and when hovering it) whenever it's active, so you remember to do it.</p>`;
    body += `<div class="sect-title">Only while…</div>
      <label class="form">this card has at least <span class="row gap"><input data-f="ctrMin" type="number" min="0" value="${e.ctrMin || ''}" placeholder="—" style="width:64px">
        <input data-f="ctrName" value="${esc(e.ctrName || 'charge')}" style="width:110px"> counters <span class="muted small">(leave empty = always)</span></span></label>`;
    return body;
  }

  function readEffectForm(root, kind) {
    const v = (f) => {
      const el = root.querySelector(`[data-f="${f}"]`);
      if (!el) return undefined;
      return el.type === 'checkbox' ? el.checked : el.value;
    };
    const raw = { kind };
    for (const f of EF_FIELDS) raw[f] = v(f);
    return E.cleanEffects([raw])[0];
  }

  /** Build / edit one effect. Resolves with the effect or null. */
  async function editEffect(initial) {
    let eff = { kind: 'pt', who: 'self', p: 1, t: 1, ...(initial || {}) };
    const { value, root } = await dialog({
      title: initial ? 'Edit effect' : 'Add effect',
      body: '<div id="ef-form" class="ef-form"></div><div class="ef-preview muted"></div>',
      buttons: [{ label: 'Cancel', value: null }, { label: 'Save effect', value: 'ok', primary: true }],
      onMount(r) {
        const form = r.querySelector('#ef-form');
        const draw = () => {
          form.innerHTML = effectFormHTML(eff);
          preview();
        };
        const preview = () => {
          const e = readEffectForm(form, eff.kind);
          r.querySelector('.ef-preview').textContent = e ? `“${E.describeEffect(e)}”` : '';
        };
        form.addEventListener('change', (ev) => {
          if (ev.target.dataset.f === 'kind') {
            eff = { ...readEffectForm(form, eff.kind), kind: ev.target.value };
            draw();
          } else if (ev.target.dataset.f === 'nFrom') {
            const n = form.querySelector('[data-f="n"]');
            if (n) n.hidden = ev.target.value === 'power';
            preview();
          } else preview();
        });
        form.addEventListener('input', preview);
        draw();
      },
    });
    if (value !== 'ok') return null;
    const kind = root.querySelector('[data-f="kind"]').value;
    const out = readEffectForm(root.querySelector('#ef-form'), kind);
    if (out && initial) {
      out.on = initial.on !== false;
      if (initial.note) out.note = initial.note;
    }
    return out;
  }

  function effectsDialog(c, onSave) {
    let list = JSON.parse(JSON.stringify(c.effects || []));
    dialog({
      title: `Effects: ${c.name}`,
      wide: true,
      body: `<p class="muted small" style="margin:0">Effects you set here are saved with your deck and apply to every copy of ${esc(c.name)}. They only work while the card is on the battlefield.</p>
        <div id="ef-list" class="ef-list"></div>
        <div class="row gap"><button class="btn" id="ef-add">+ Add effect</button>${c.oracle ? '<button class="btn ghost" id="ef-suggest">Suggest from card text</button>' : ''}</div>
        ${c.oracle ? `<details><summary class="muted small">Card text</summary><p class="small oracle">${esc(c.oracle)}${c.backOracle ? `<br><br>${esc(c.backOracle)}` : ''}</p></details>` : ''}`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', primary: true }],
      onMount(root) {
        const draw = () => {
          root.querySelector('#ef-list').innerHTML = list.length
            ? list
                .map(
                  (e, i) => `<div class="ef-row ${e.on ? '' : 'off'}">
                    <label class="switch" title="On/off"><input type="checkbox" data-on="${i}" ${e.on ? 'checked' : ''}><span></span></label>
                    <span class="ef-text">${esc(E.describeEffect(e))}${e.note ? `<br><span class="muted small">${esc(e.note)}</span>` : ''}</span>
                    <button class="btn tiny" data-edit="${i}">Edit</button><button class="btn tiny" data-del="${i}">Remove</button></div>`,
                )
                .join('')
            : '<p class="muted" style="margin:0">No effects yet.</p>';
        };
        draw();
        root.addEventListener('change', (e) => {
          if (e.target.dataset.on) {
            list[Number(e.target.dataset.on)].on = e.target.checked;
            draw();
          }
        });
        root.addEventListener('click', async (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.id === 'ef-add') {
            const eff = await editEffect(null);
            if (eff) list.push(eff);
          } else if (b.id === 'ef-suggest') {
            const sug = I.suggestEffects(c).suggestions;
            if (!sug.length) toast("I couldn't find anything I recognise in this card's text. Use + Add effect instead.");
            for (const s of sug) if (!list.some((x) => JSON.stringify({ ...x, on: true, note: undefined }) === JSON.stringify({ ...s.effect, on: true, note: undefined }))) list.push(s.effect);
          } else if (b.dataset.edit) {
            const i = Number(b.dataset.edit);
            const eff = await editEffect(list[i]);
            if (eff) list[i] = eff;
          } else if (b.dataset.del) list.splice(Number(b.dataset.del), 1);
          draw();
        });
      },
    }).then(({ value }) => {
      if (value !== 'ok') return;
      if (onSave) onSave(list);
      else act({ type: 'setEffects', cardId: c.id, effects: list });
    });
  }

  /* ------------------------------------------------------- tokens etc. */

  function tokenDialog(pid = S.you) {
    dialog({
      title: 'Create a token',
      wide: true,
      body: `<div class="row gap"><input id="tk-q" placeholder="Search Scryfall tokens, e.g. Treasure, Zombie, Soldier" style="flex:1" data-noenter="1"><button class="btn primary" id="tk-go">Search</button>
          <label class="row gap small muted">How many <input id="tk-n" type="number" value="1" min="1" max="30" style="width:64px"></label></div>
        <div class="quick">${['Treasure', 'Clue', 'Food', 'Soldier', 'Zombie', 'Goblin', 'Spirit', 'Beast', 'Saproling', 'Blood', 'Map']
          .map((q) => `<button class="btn small" data-q="${q}">${q}</button>`)
          .join('')}</div>
        <div id="tk-res" class="token-results"></div>
        <div class="sect-title">…or make your own</div>
        <div class="row gap"><input id="tk-name" placeholder="Name, e.g. Elemental" style="flex:1" data-noenter="1"><input id="tk-pt" placeholder="P/T e.g. 3/3" style="width:110px" data-noenter="1"><button class="btn" id="tk-custom">Create</button></div>
        <div class="row gap tk-pic"><button class="btn small" id="tk-pic">Add a picture…</button><span class="muted small" id="tk-pic-name">optional, any image</span><img id="tk-pic-prev" alt="" hidden></div>`,
      buttons: [{ label: 'Close', value: null }],
      onMount(root, close) {
        let results = [];
        let picture = null;
        const count = () => clamp(Number.parseInt(root.querySelector('#tk-n').value, 10) || 1, 1, 30);
        const search = async (q) => {
          const box = root.querySelector('#tk-res');
          box.innerHTML = '<p class="muted">Searching…</p>';
          try {
            results = await I.searchTokens(q);
            box.innerHTML = results.length
              ? results.map((t, i) => `<button data-tk="${i}" title="${esc(t.name)} ${esc(t.typeLine)}"><img src="${esc(t.img)}" alt="${esc(t.name)}" loading="lazy"></button>`).join('')
              : '<p class="muted">No tokens found. Make your own below.</p>';
          } catch (err) {
            box.innerHTML = `<p class="err">${esc(err.message)}</p>`;
          }
        };
        root.querySelector('#tk-q').addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            search(e.target.value);
          }
        });
        root.addEventListener('click', (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.id === 'tk-pic') {
            pickFile().then(async (file) => {
              if (!file) return;
              try {
                picture = await fileToCardImage(file);
                root.querySelector('#tk-pic-name').textContent = file.name;
                const prev = root.querySelector('#tk-pic-prev');
                prev.src = picture;
                prev.hidden = false;
              } catch (err) {
                toast(err.message, 'error');
              }
            });
            return;
          }
          if (b.id === 'tk-go') search(root.querySelector('#tk-q').value);
          else if (b.dataset.q) {
            root.querySelector('#tk-q').value = b.dataset.q;
            search(b.dataset.q);
          } else if (b.dataset.tk !== undefined) {
            const t = results[Number(b.dataset.tk)];
            if (!t) return;
            act({ type: 'createToken', ...t, count: count(), playerId: pid });
            close(null);
          } else if (b.id === 'tk-custom') {
            const name = root.querySelector('#tk-name').value.trim();
            if (!name) return;
            const pt = root.querySelector('#tk-pt').value.trim();
            act({ type: 'createToken', name, pt, typeLine: `Token${pt ? ' Creature' : ''}`, count: count(), playerId: pid, ...(picture ? { upload: picture } : {}) });
            close(null);
          }
        });
      },
    });
  }

  /* ---------------------------------------------------------- deck dialog */

  function savedDecks() {
    return Store.get(DECKS_KEY) || [];
  }
  /** The little colour box next to a deck: its own colour, else the outside colour of its sleeve. */
  function deckColor(d) {
    return (d && (d.color || (d.sleeve && d.sleeve.backColor))) || '#2b3a67';
  }
  function saveDecks(list, opts = {}) {
    // stamp edits / note deletions so a logged-in account can sync them
    if (!opts.fromCloud && window.MTGCloud) window.MTGCloud.noteDecks(savedDecks(), list);
    return Store.set(DECKS_KEY, list.slice(0, 20));
  }
  function rememberDeck(deck) {
    const all = savedDecks();
    const old = all.find((d) => d.name === deck.name) || {};
    const list = all.filter((d) => d.name !== deck.name);
    // re-importing a deck keeps its sleeves, colour and cover card
    const keep = {};
    for (const k of ['sleeve', 'color', 'cover']) if (old[k]) keep[k] = old[k];
    list.unshift({ ...keep, name: deck.name, cards: deck.cards, savedAt: Date.now() });
    saveDecks(list);
  }
  /** Keep the saved copy of a deck in sync when effects are edited mid-game. */
  /** Effects you set up are saved into every saved deck with that card, and into a per-card library. */
  function updateSavedDeckEffects(cardName, effects) {
    const list = savedDecks();
    let changed = false;
    for (const d of list)
      for (const c of d.cards || [])
        if (c.name === cardName) {
          c.effects = effects;
          changed = true;
        }
    if (changed && !saveDecks(list)) toast("Couldn't save the effects into your saved decks: this browser's storage is full. Delete old games in the lobby to make room.", 'error');
    const lib = Store.get(FX_KEY) || {};
    if (effects && effects.length) lib[cardName] = effects;
    else delete lib[cardName];
    Store.set(FX_KEY, lib);
    if (window.MTGCloud) window.MTGCloud.changed();
  }
  /** Fill in effects from the per-card library for cards that have none. */
  function withKnownEffects(deck) {
    const lib = Store.get(FX_KEY) || {};
    return { ...deck, cards: (deck.cards || []).map((c) => (c.effects && c.effects.length) || !lib[c.name] ? c : { ...c, effects: lib[c.name] }) };
  }
  /** Effects you already set up for a card in any of your saved decks. */
  function knownEffects(cardName) {
    for (const d of savedDecks()) for (const c of d.cards) if (c.name === cardName && c.effects && c.effects.length) return { effects: c.effects, deck: d.name };
    const lib = Store.get(FX_KEY) || {};
    if (lib[cardName] && lib[cardName].length) return { effects: lib[cardName], deck: 'your saved effects' };
    return null;
  }

  function deckDialog() {
    dialog({
      title: 'Load a deck',
      wide: true,
      body: `<div id="dk-saved"></div>
        <div class="sect-title">Import a new deck</div>
        <p class="muted small" style="margin:0">On Archidekt open your deck → <b>Export</b> → choose the text format that includes set codes
          (lines look like <code>1x Sol Ring (c21) 263</code>) → copy, and paste it below. Lists from Moxfield, MTG Arena or plain <code>1 Sol Ring</code> lines work too.
          Put commanders under a <code>Commander</code> heading, or keep Archidekt's <code>[Commander]</code> tag.</p>
        <label class="form">Deck name <input id="dk-name" placeholder="My deck" maxlength="80"></label>
        <textarea id="dk-text" placeholder="Commander\n1x Atraxa, Praetors' Voice (2x2) 190\n\nDeck\n1x Sol Ring (c21) 263\n..."></textarea>
        <div id="dk-msg"></div>
        <div id="dk-report"></div>`,
      buttons: [{ label: 'Cancel', value: null }],
      onMount(root, close) {
        const mf = root.querySelector('.mf');
        const go = document.createElement('button');
        go.className = 'btn primary';
        go.textContent = 'Import';
        mf.appendChild(go);
        const msg = root.querySelector('#dk-msg');
        let imported = null;
        let report = [];

        const drawSaved = () => {
          const saved = savedDecks();
          root.querySelector('#dk-saved').innerHTML = saved.length
            ? `<div class="sect-title">Decks you imported before</div><div class="saved-decks">${saved
                .map(
                  (d, i) => `<div class="saved-deck"><span class="deck-sw" style="background:${esc(deckColor(d))}"></span><span class="nm">${esc(d.name)}</span><span class="muted small">${d.cards.reduce((s, c) => s + (c.qty || 1), 0)} cards</span>
                    ${me() && me().deckName === d.name && S.turn.active ? `<button class="btn small" data-upd="${i}" title="Swap in new art, printings and effects without changing the game">Update art</button>` : ''}
                    <button class="btn small primary" data-use="${i}">Use</button><button class="btn small" data-rename="${i}">Rename</button><button class="btn small" data-remove="${i}">Remove</button></div>`,
                )
                .join('')}</div>`
            : '';
        };
        drawSaved();

        const load = async (deck) => {
          const ready = window.MTGDecks ? await window.MTGDecks.forGame(withKnownEffects(deck)) : withKnownEffects(deck);
          if (!ready) return;
          const r = await act({ type: 'loadDeck', deck: ready });
          if (!r.error) {
            toast(`Loaded "${deck.name}". Click "Start game" when everyone is ready.`);
            close(null);
          }
        };

        root.addEventListener('click', async (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          const saved = savedDecks();
          if (b.dataset.upd) {
            const d = saved[Number(b.dataset.upd)];
            const ready = window.MTGDecks ? await window.MTGDecks.forGame(d) : d;
            if (!ready) return;
            const r = await act({ type: 'updateDeckArt', deck: ready });
            if (!r.error) {
              toast('Deck art updated. Nothing else in the game changed.');
              close(null);
            }
            return;
          }
          if (b.dataset.use) {
            const d = saved[Number(b.dataset.use)];
            if (d.cards.some((c) => c.cmc === undefined || c.colors === undefined)) {
              b.disabled = true;
              b.textContent = 'Updating card data…';
              try {
                await I.refreshTemplates(d.cards);
                saveDecks(saved);
              } catch (err) {
                toast(`Couldn't update card data (${err.message}). Loading the deck anyway.`, 'error');
              }
            }
            load(d);
          }
          if (b.dataset.rename) {
            const d = saved[Number(b.dataset.rename)];
            const n = await askText('Rename deck', d.name, '', 'New name');
            if (n && n !== d.name) {
              d.name = n;
              saveDecks(saved);
              drawSaved();
            }
          }
          if (b.dataset.remove) {
            const d = saved[Number(b.dataset.remove)];
            if (await confirmBox('Remove deck?', `Remove "${esc(d.name)}" from your saved decks? (Games already using it aren't affected.)`, 'Remove', true)) {
              saved.splice(Number(b.dataset.remove), 1);
              saveDecks(saved);
              drawSaved();
            }
          }
          if (b.dataset.editsug) {
            const i = Number(b.dataset.editsug);
            const eff = await editEffect(report[i].effect);
            if (eff) {
              report[i].effect = eff;
              report[i].text = E.describeEffect(eff);
              report[i].checked = true;
              drawReport();
            }
          }
        });
        root.addEventListener('change', (e) => {
          if (e.target.dataset.sug) report[Number(e.target.dataset.sug)].checked = e.target.checked;
        });

        const drawReport = () => {
          const box = root.querySelector('#dk-report');
          if (!report.length) return (box.innerHTML = '');
          box.innerHTML = `<div class="sect-title">Automation report: effects I can set up for you</div>
            <p class="muted small" style="margin:0">Tick the ones that are right. You can change any of them later (right-click a card → Effects…).</p>
            <div class="report">${report
              .map((r, i) =>
                r.warn
                  ? `<div class="rep warn">⚠ <b>${esc(r.card)}</b>: ${esc(r.warn)}</div>`
                  : `<label class="rep"><input type="checkbox" data-sug="${i}" ${r.checked ? 'checked' : ''}> <b>${esc(r.card)}</b>: ${esc(r.text)}${
                      r.conditional ? ' <span class="muted">(conditional, switch it on/off in game)</span>' : ''
                    }${r.from ? ` <span class="muted">(from your deck "${esc(r.from)}")</span>` : ''} <button class="btn tiny" data-editsug="${i}">Edit</button></label>`,
              )
              .join('')}</div>`;
        };

        go.addEventListener('click', async () => {
          if (imported) {
            imported.name = root.querySelector('#dk-name').value.trim() || imported.name;
            for (const c of imported.cards) c.effects = [];
            for (const r of report) if (!r.warn && r.checked) imported.cards[r.idx].effects.push(r.effect);
            if (window.MTGDecks) await window.MTGDecks.applyCollection(imported.cards, savedDecks());
            rememberDeck(imported);
            return load(imported);
          }
          go.disabled = true;
          msg.className = 'muted';
          msg.textContent = 'Importing…';
          try {
            const res = await I.importDeck(root.querySelector('#dk-text').value, (t) => (msg.textContent = t));
            imported = { name: root.querySelector('#dk-name').value.trim() || res.name, cards: res.cards };
            const lines = [`Found ${res.total} cards${res.commanders.length ? ` · Commander: ${res.commanders.join(', ')}` : ''}.`];
            if (res.missing.length) lines.push(`Couldn't find on Scryfall (they'll show as text): ${res.missing.join(', ')}`);
            if (res.warning) lines.push(res.warning);
            if (S.format === 'commander' && !res.commanders.length) lines.push('No commander detected. You can still play; move your commander to the command zone with right-click.');
            msg.className = res.missing.length || res.warning ? 'err' : 'ok';
            msg.textContent = lines.join('\n');
            // automation report
            report = [];
            res.cards.forEach((c, idx) => {
              const known = knownEffects(c.name);
              if (known) {
                for (const e of known.effects) report.push({ idx, card: c.name, effect: e, text: E.describeEffect(e), checked: true, from: known.deck });
                return;
              }
              const sug = I.suggestEffects(c);
              for (const s of sug.suggestions) report.push({ idx, card: c.name, effect: s.effect, text: s.text, conditional: s.conditional, checked: true });
              if (sug.unhandled) report.push({ idx, card: c.name, warn: "has power/toughness text I can't set up automatically. Use Effects… or the P/T bonus in game." });
            });
            drawReport();
            go.textContent = 'Use this deck';
          } catch (err) {
            msg.className = 'err';
            msg.textContent = err.message;
          }
          go.disabled = false;
        });
        root.querySelector('#dk-text').addEventListener('input', () => {
          imported = null;
          report = [];
          drawReport();
          go.textContent = 'Import';
        });
      },
    });
  }

  /* ------------------------------------------------------------ settings */

  const FELTS = ['#1a2a24', '#1d2a3a', '#2b1f33', '#3a1f1f', '#3b3220', '#1f3333', '#2a2a2a', '#0f3d24'];

  /* -------------------------------------------- device preferences */

  /** Hold-to-tap + timing test card (shared by the lobby and in-game settings). */
  function holdPrefsHTML() {
    return `<div class="sect-title">Clicking cards (computer)</div>
      <label class="row gap"><input type="checkbox" id="pf-hold" ${holdTapOn() ? 'checked' : ''}> Hold to tap: a click opens a card's menu, holding taps it (lands always tap on click)</label>
      <div class="row gap"><button class="btn small" id="pf-holdtest" type="button">Hold timing &amp; test card…</button><button class="btn small" id="pf-menu" type="button">Card menu order…</button></div>`;
  }
  function wireHoldPrefs(root) {
    root.querySelector('#pf-hold').addEventListener('change', (e) => Store.set(HOLD_KEY, e.target.checked));
    root.querySelector('#pf-holdtest').addEventListener('click', holdTestDialog);
    root.querySelector('#pf-menu').addEventListener('click', menuOrderDialog);
  }

  /** Try the hold timing on a card of your choice. */
  function holdTestDialog() {
    const names = [...new Set(savedDecks().flatMap((d) => (d.cards || []).filter((c) => c.img && !/\bLand\b/.test(c.typeLine || '')).map((c) => c.name)))].sort();
    const pick = Store.get('mtgtt.holdCard') || names[0] || '';
    const imgOf = (n) => {
      for (const d of savedDecks()) for (const c of d.cards || []) if (c.name === n && c.img) return c.img;
      return '';
    };
    dialog({
      title: 'Hold timing',
      body: `<label class="form">How long to hold before it taps: <b id="ht-v">${holdMs()} ms</b>
          <input type="range" id="ht-ms" min="60" max="600" step="10" value="${holdMs()}"></label>
        ${names.length ? `<label class="form">Test card <select id="ht-card">${names.map((n) => `<option ${n === pick ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
        <div class="ht-area"><div class="ht-card" id="ht-card-el">${pick && imgOf(pick) ? `<img src="${esc(imgOf(pick))}" alt="" draggable="false">` : '<div class="back">✦</div>'}</div>
          <div class="ht-out muted" id="ht-out">Click it, then try holding it.</div></div>`,
      buttons: [{ label: 'Done', value: null, primary: true }],
      onMount(root) {
        const card = root.querySelector('#ht-card-el');
        const out = root.querySelector('#ht-out');
        root.querySelector('#ht-ms').addEventListener('input', (e) => {
          Store.set('mtgtt.holdMs', Number(e.target.value));
          root.querySelector('#ht-v').textContent = `${e.target.value} ms`;
        });
        const sel = root.querySelector('#ht-card');
        if (sel)
          sel.addEventListener('change', () => {
            Store.set('mtgtt.holdCard', sel.value);
            card.innerHTML = `<img src="${esc(imgOf(sel.value))}" alt="" draggable="false">`;
          });
        let timer = null;
        let held = false;
        card.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          held = false;
          timer = setTimeout(() => {
            held = true;
            card.classList.toggle('tapped');
            out.textContent = card.classList.contains('tapped') ? 'Held: tapped!' : 'Held: untapped!';
          }, holdMs());
        });
        const up = () => {
          clearTimeout(timer);
          if (timer && !held) {
            out.textContent = 'Click: this would open the menu.';
            card.classList.add('hold-flash');
            setTimeout(() => card.classList.remove('hold-flash'), 200);
          }
          timer = null;
        };
        card.addEventListener('pointerup', up);
        card.addEventListener('pointerleave', () => {
          clearTimeout(timer);
          timer = null;
        });
      },
    });
  }

  /** Drag the card menu's options into your order; untick to hide them under "Hidden options". */
  function menuOrderDialog() {
    const pref = menuPrefs();
    const sections = MENU_CATALOG.map(([title, list]) => {
      const sorted = list.slice().sort((a, b) => {
        const ia = pref.order.indexOf(a[0]);
        const ib = pref.order.indexOf(b[0]);
        return (ia < 0 ? 1000 + list.indexOf(a) : ia) - (ib < 0 ? 1000 + list.indexOf(b) : ib);
      });
      return `<div class="sect-title">${esc(title)}</div><div class="mo-list">${sorted
        .map(([k, l]) => `<div class="mo-row" draggable="true" data-k="${esc(k)}"><span class="mo-grip">⠿</span><span class="mo-l">${esc(l)}</span>
          <button class="btn tiny" data-up type="button">▲</button><button class="btn tiny" data-down type="button">▼</button>
          <label class="small"><input type="checkbox" data-show ${pref.hidden.includes(k) ? '' : 'checked'}> show</label></div>`)
        .join('')}</div>`;
    }).join('');
    dialog({
      title: 'Card menu order',
      wide: true,
      body: `<p class="muted small" style="margin:0">Drag options into the order you like (or use ▲ ▼). Untick "show" to tuck an option under <b>Hidden options</b> at the bottom of the menu.</p>${sections}
        <button class="btn small" id="mo-reset" type="button">Reset to default</button>`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', primary: true }],
      onMount(root) {
        let dragEl = null;
        root.addEventListener('dragstart', (e) => {
          dragEl = e.target.closest('.mo-row');
          if (dragEl) dragEl.classList.add('dragging');
        });
        root.addEventListener('dragend', () => {
          if (dragEl) dragEl.classList.remove('dragging');
          dragEl = null;
        });
        root.addEventListener('dragover', (e) => {
          const over = e.target.closest('.mo-row');
          if (!dragEl || !over || over === dragEl || over.parentElement !== dragEl.parentElement) return;
          e.preventDefault();
          const r = over.getBoundingClientRect();
          over.parentElement.insertBefore(dragEl, e.clientY < r.top + r.height / 2 ? over : over.nextSibling);
        });
        root.addEventListener('click', (e) => {
          const row = e.target.closest('.mo-row');
          if (e.target.id === 'mo-reset') {
            Store.set(MENU_KEY, { order: [], hidden: [] });
            toast('Card menu back to default.');
            return root.querySelector('.mf .btn').click();
          }
          if (!row) return;
          if (e.target.closest('[data-up]') && row.previousElementSibling) row.parentElement.insertBefore(row, row.previousElementSibling);
          if (e.target.closest('[data-down]') && row.nextElementSibling) row.parentElement.insertBefore(row.nextElementSibling, row);
        });
      },
    }).then(({ value, root }) => {
      if (value !== 'ok') return;
      const rows = [...root.querySelectorAll('.mo-row')];
      Store.set(MENU_KEY, { order: rows.map((r) => r.dataset.k), hidden: rows.filter((r) => !r.querySelector('[data-show]').checked).map((r) => r.dataset.k) });
      toast('Card menu saved.');
    });
  }

  /** Lobby settings: this device's preferences, and defaults for games you join or host. */
  function lobbySettingsDialog() {
    const pref = Store.get(LAYOUT_KEY) || 'auto';
    const defs = Store.get(DEFAULTS_KEY) || {};
    dialog({
      title: 'Settings',
      body: `${holdPrefsHTML()}
        <div class="sect-title">Defaults for new games</div>
        <label class="row gap">Your colour <input type="color" id="ls-col" value="${esc(defs.color || '#4f8fe0')}"><label class="small"><input type="checkbox" id="ls-col-on" ${defs.color ? 'checked' : ''}> use it</label></label>
        <label class="row gap">Battlefield colour <input type="color" id="ls-felt" value="${esc(defs.felt || '#1a2a24')}"><label class="small"><input type="checkbox" id="ls-felt-on" ${defs.felt ? 'checked' : ''}> use it</label></label>
        <label class="row gap"><input type="checkbox" id="ls-stack" ${defs.autoStack ? 'checked' : ''}> Stack lands and artifacts with the same name automatically</label>
        <div class="sect-title">This device</div>
        <label class="row gap">Layout <select id="ls-layout">
          <option value="auto" ${pref === 'auto' ? 'selected' : ''}>Automatic (phone layout on touch screens)</option>
          <option value="phone" ${pref === 'phone' ? 'selected' : ''}>Phone / touch layout</option>
          <option value="desktop" ${pref === 'desktop' ? 'selected' : ''}>Computer layout</option></select></label>
        <label class="row gap"><input type="checkbox" id="ls-arrows" ${Store.get('mtgtt.phoneArrows') === false ? '' : 'checked'}> Phone: show the map arrows</label>
        <label class="row gap"><input type="checkbox" id="ls-piles" ${Store.get('mtgtt.phonePiles') === false ? '' : 'checked'}> Phone: show library &amp; graveyard at the side</label>
        <label class="row gap"><input type="checkbox" id="ls-log" ${Store.get('mtgtt.phoneLog') ? 'checked' : ''}> Phone: show the log beside the battlefield</label>
        <div class="row gap"><button class="btn small" id="ls-zoom" type="button">Reset combat zoom</button></div>`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', primary: true }],
      onMount(root) {
        wireHoldPrefs(root);
        root.querySelector('#ls-col').addEventListener('input', () => (root.querySelector('#ls-col-on').checked = true));
        root.querySelector('#ls-felt').addEventListener('input', () => (root.querySelector('#ls-felt-on').checked = true));
        root.querySelector('#ls-zoom').addEventListener('click', () => {
          Store.remove('mtgtt.combatZoom.desktop');
          Store.remove('mtgtt.combatZoom.phone');
          toast('Combat zoom reset.');
        });
      },
    }).then(({ value, root }) => {
      if (value !== 'ok') return;
      Store.set(DEFAULTS_KEY, {
        color: root.querySelector('#ls-col-on').checked ? root.querySelector('#ls-col').value : null,
        felt: root.querySelector('#ls-felt-on').checked ? root.querySelector('#ls-felt').value : null,
        autoStack: root.querySelector('#ls-stack').checked,
      });
      Store.set('mtgtt.phoneArrows', root.querySelector('#ls-arrows').checked);
      Store.set('mtgtt.phonePiles', root.querySelector('#ls-piles').checked);
      Store.set('mtgtt.phoneLog', root.querySelector('#ls-log').checked);
      Store.set(LAYOUT_KEY, root.querySelector('#ls-layout').value);
      toast('Settings saved.');
    });
  }

  /** Apply your default colours / auto-stack once, the first time you're in a game. */
  const DEFAULTS_KEY = 'mtgtt.defaults';
  function applyDefaults() {
    const m = me();
    if (!m || !S) return;
    const key = `mtgtt.defaultsApplied.${S.id}.${m.id}`;
    if (Store.get(key)) return;
    Store.set(key, true);
    const defs = Store.get(DEFAULTS_KEY) || {};
    if (defs.color && defs.color !== m.color) act({ type: 'setPlayerColor', color: defs.color });
    if (defs.felt && defs.felt !== m.bfColor) act({ type: 'setColor', color: defs.felt });
    if (defs.autoStack && !m.autoStack) act({ type: 'setAutoStack', value: true });
  }

  const PLAYER_COLORS = ['#e05252', '#4f8fe0', '#4caf6a', '#d6a531', '#a66bd6', '#e07a3a', '#3fb6b0', '#d65f9c', '#9aa3b2'];
  function settingsDialog() {
    const st = S.settings;
    const host = session && session.isHost;
    const mine = me();
    const pref = Store.get(LAYOUT_KEY) || 'auto';
    dialog({
      title: 'Settings',
      body: `<div class="sect-title">Your colour</div>
        <div class="felts">${PLAYER_COLORS.map((c) => `<button class="felt ${mine && mine.color === c ? 'on' : ''}" data-pcol="${c}" style="background:${c}" title="${c}"></button>`).join('')}
          <label class="felt custom" title="Pick any colour"><input type="color" id="st-pcol" value="${(mine && mine.color) || '#4f8fe0'}"></label></div>
        <div class="sect-title">Your battlefield colour</div>
        <div class="felts">${FELTS.map((c) => `<button class="felt ${mine && mine.bfColor === c ? 'on' : ''}" data-felt="${c}" style="background:${c}" title="${c}"></button>`).join('')}
          <label class="felt custom" title="Pick any colour"><input type="color" id="st-felt" value="${(mine && mine.bfColor) || '#1a2a24'}"></label>
          <button class="btn small" data-felt="">Default</button></div>
        <label class="row gap"><input type="checkbox" id="st-autostack" ${mine && mine.autoStack ? 'checked' : ''}> Stack lands and artifacts with the same name automatically</label>
        ${holdPrefsHTML()}
        <div class="sect-title">Game</div>
        <label class="row gap"><input type="checkbox" id="st-untap" ${st.autoUntap ? 'checked' : ''}> Untap automatically when a turn passes</label>
        <label class="row gap"><input type="checkbox" id="st-draw" ${st.autoDraw ? 'checked' : ''}> Draw automatically when a turn passes</label>
        <label class="row gap">Starting life <input type="number" id="st-life" value="${st.startingLife}" style="width:80px"></label>
        <div class="sect-title">This device</div>
        <label class="row gap"><input type="checkbox" id="st-arrows" ${Store.get('mtgtt.phoneArrows') === false ? '' : 'checked'}> Phone: show the map arrows</label>
        <label class="row gap"><input type="checkbox" id="st-piles" ${Store.get('mtgtt.phonePiles') === false ? '' : 'checked'}> Phone: show library &amp; graveyard at the side</label>
        <label class="row gap">Layout <select id="st-layout">
          <option value="auto" ${pref === 'auto' ? 'selected' : ''}>Automatic (phone layout on touch screens)</option>
          <option value="phone" ${pref === 'phone' ? 'selected' : ''}>Phone / touch layout</option>
          <option value="desktop" ${pref === 'desktop' ? 'selected' : ''}>Computer layout</option></select></label>
        ${host
          ? `<div class="sect-title">Players</div>${S.players
              .filter((p) => p.id !== S.you)
              .map((p) => `<div class="row gap"><span style="flex:1">${esc(p.name)}</span><button class="btn small danger" data-remove="${p.id}">Remove</button></div>`)
              .join('') || '<p class="muted small" style="margin:0">No other players yet.</p>'}
             <div class="sect-title">Backup</div><div><button class="btn small" id="st-backup">Download a backup of this game</button></div>`
          : ''}`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', primary: true }],
      onMount(root) {
        root.addEventListener('click', async (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.dataset.pcol) {
            act({ type: 'setPlayerColor', color: b.dataset.pcol });
            for (const x of $$('[data-pcol]', root)) x.classList.toggle('on', x === b);
          }
          if (b.dataset.felt !== undefined) {
            act({ type: 'setColor', color: b.dataset.felt });
            for (const x of $$('.felt', root)) x.classList.toggle('on', x === b);
          }
          if (b.dataset.remove) {
            const p = playerById(b.dataset.remove);
            if (await confirmBox('Remove player?', `Remove ${esc(p.name)} and all their cards from the game?`, 'Remove', true)) {
              act({ type: 'removePlayer', playerId: p.id });
              b.closest('.row').remove();
            }
          }
          if (b.id === 'st-backup') downloadJSON(session.game, `mtg-game-${S.id}-${new Date().toISOString().slice(0, 10)}.json`);
        });
        root.querySelector('#st-felt').addEventListener('change', (e) => act({ type: 'setColor', color: e.target.value }));
        root.querySelector('#st-pcol').addEventListener('change', (e) => act({ type: 'setPlayerColor', color: e.target.value }));
        root.querySelector('#st-autostack').addEventListener('change', (e) => act({ type: 'setAutoStack', value: e.target.checked }));
        wireHoldPrefs(root);
      },
    }).then(async ({ value, root }) => {
      if (value !== 'ok') return;
      const u = root.querySelector('#st-untap').checked;
      const d = root.querySelector('#st-draw').checked;
      const l = Number.parseInt(root.querySelector('#st-life').value, 10);
      const layout = root.querySelector('#st-layout').value;
      Store.set('mtgtt.phoneArrows', root.querySelector('#st-arrows').checked);
      Store.set('mtgtt.phonePiles', root.querySelector('#st-piles').checked);
      render();
      if (u !== st.autoUntap) await act({ type: 'setting', key: 'autoUntap', value: u });
      if (d !== st.autoDraw) await act({ type: 'setting', key: 'autoDraw', value: d });
      if (Number.isFinite(l) && l !== st.startingLife) await act({ type: 'setting', key: 'startingLife', value: l });
      if (layout !== pref) {
        Store.set(LAYOUT_KEY, layout);
        location.reload();
      }
    });
  }

  function helpDialog() {
    const phone = U.phone;
    dialog({
      title: 'How to play',
      wide: true,
      body: phone
        ? `<div class="help-grid">
        <b>Your hand</b><span>Tap a card to see it. Drag it up to play it (lands go to the battlefield, everything else to the stack). Hold, then slide sideways to re-order.</span>
        <b>Battlefield</b><span>Drag to look around, pinch to zoom. Tap a land to tap it. Tap anything else for its options. Hold a card, then drag to move it. Hold and let go for the menu.</span>
        <b>Stack</b><span>Tap a spell on the stack for Resolves / Doesn't resolve.</span>
        <b>Moving cards</b><span>While dragging, Graveyard / Exile / Hand / Library / Command targets appear at the sides of the screen.</span>
        <b>Getting around</b><span>The ▲ ▼ ◀ ▶ buttons move between your battlefield, opponents (in turn order) and, during combat, the combat zone. <i>Current player</i> at the top jumps to whoever's turn it is; <i>Return</i> brings you back.</span>
        <b>Combat</b><span>Tap the Combat phase. Drag creatures to the top edge to attack (or block), or tap the combat zone. Done is in the bar at the bottom.</span>
        <b>Library &amp; graveyard</b><span>They peek in from the right edge. Tap the library for its menu, double-tap to draw. <i>Other zones</i> shows exile and the command zone.</span>
        <b>Life</b><span>Tap a life badge. Slide right for damage, left for gain, ±1 to fine-tune; it's applied when you close the window (Undo fixes mistakes).</span>
        <b>Log &amp; chat</b><span>The Log button at the top shows the log beside the battlefield, with a chat box under it.</span>
        <b>Land stacks</b><span>Hold a land or artifact and drop it on another: the bottom half puts it in front, the top half at the back. Dragging the front card moves the whole stack; give a card a wiggle while dragging to pull it out.</span>
        <b>Menu ☰</b><span>All battlefields, zoom, d20, tokens, proliferate, undo and settings (hide the arrows or the side piles there).</span>
        <b>Phases</b><span>Tap the phases along the top as you go. Pass turn is at the end. Portrait or landscape both work.</span>
      </div>`
        : `<div class="help-grid">
        <b>Move cards</b><span>Drag them anywhere: battlefield, hand (drop between cards to sort), the stack, your piles, or another player's battlefield.</span>
        <b>Tap / untap</b><span>Click a card on the battlefield, or hover it and press <kbd>T</kbd> / <kbd>Space</kbd>.</span>
        <b>Card details</b><span>Hover a card for a big image plus its total power/toughness, counters and effects. Right-click for every option, including <i>Open on Scryfall</i>.</span>
        <b>Play from hand</b><span>Double-click a card in your hand, or drag it out. Drag it to the Stack to cast it so others can respond.</span>
        <b>Stack</b><span>Double-click to resolve. Right-click for Resolves / Doesn't resolve.</span>
        <b>Equipment &amp; auras</b><span>Drag one onto a creature to attach it (or right-click → Attach to…).</span>
        <b>Effects</b><span>Right-click → Effects… to set up what a card does (anthems, "for each" bonuses, extra counters, keywords). Totals update automatically.</span>
        <b>Library</b><span>Click for the menu (draw, mill, peek, reveal X, reveal until…, search, shuffle). Double-click (or <kbd>D</kbd>) to draw.</span>
        <b>Counters</b><span>Right-click a permanent → Counters…: type numbers or use ± and press Save (✕ throws changes away). Permanents with counters show them when right-clicked.</span>
        <b>Combat</b><span>Click the Combat phase (or Combat). Drag creatures up from the bottom row onto the player or a planeswalker; defenders drag blockers onto a column. − / + zooms, <i>Modifiers</i> shows +X / ×N on every attacker, <i>View field</i> hides the screen for a moment. In All battlefields, <i>Per player</i> puts combat over each player's square. +X / ×N change a column's damage; everyone presses Done when ready.</span>
        <b>Reactions</b><span>Hover a chat or log line and click ☺︎ on the left.</span>
        <b>Clicking cards</b><span>With hold-to-tap on (Settings): click a card for its menu, hold it a moment to tap. Lands always tap on click; set any card to "click taps" in Edit card info (e.g. Sol Ring). Settings also lets you reorder or hide card-menu options.</span>
        <b>Zones</b><span>Your library, graveyard and exile sit on your battlefield. Click to use them, drag cards onto them, or hold one for a moment and drag to move it. Everyone sees where you put them. Your commander is in the tab under your life: drag it out to cast it.</span>
        <b>Token piles</b><span>Right-click a pile (or click it to open its menu) for its panel: move tokens between Able / Tapped / Can't tap with the ticker.</span>
        <b>Highlighting</b><span>Middle-click a card to highlight it in your colour (e.g. targets of your spell). Middle-click again to remove. Several players split the glow.</span>
        <b>Token piles</b><span>Right-click a token → Make pile. The bar shows Able / Tapped / Can't tap: click a number to move tokens between them; clicking the card taps one. At the start of your turn the pile asks before untapping. Drag the pile into combat and choose how many attack.</span>
        <b>Random</b><span>Random number between any min and max, rolled on your battlefield.</span>
        <b>GIFs</b><span>Drag a GIF file onto the log/chat (or paste one into the chat box). GIFs dragged straight from Giphy, Tenor or Imgur work too.</span>
        <b>Token pictures</b><span>When making your own token, "Add a picture…". Any token: right-click → Upload a picture….</span>
        <b>Land stacks</b><span>Drop a land or artifact onto another: bottom half = in front, top half = at the back, or onto a name bar to slot it in. Drag the front card to move the whole stack, drag a back card to re-order it, and wiggle a card while dragging to break it off. Settings can stack same-name ones automatically.</span>
        <b>Life</b><span>± buttons, or click the number for the slider (applies when you click away).</span>
        <b>Editing cards</b><span>Right-click → Edit card info… for new base P/T, types or text. Commanders also have Edit commander tax….</span>
        <b>Losing</b><span>"I'm out" under your life. You can still chat and play with your own cards; none of it is logged. The last player standing wins.</span>
        <b>Opponents' stuff</b><span>Changing anything on another player's battlefield, hand, library or life asks them first.</span>
        <b>Battlefields</b><span>Wheel zooms, drag an empty spot to scroll. "All battlefields" shows everyone in turn order; "My battlefield" shows only yours.</span>
        <b>d20</b><span>Click d20 to drop a die on your battlefield, then flick it (quick drag &amp; release). Click a rolled die to remove it.</span>
        <b>Other keys</b><span><kbd>F</kbd> transform · <kbd>U</kbd> untap all · <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo · <kbd>Enter</kbd> chat · <kbd>Esc</kbd> close</span>
      </div>`,
    });
  }

  /* ============================================================= viewer */

  async function openViewer(pid, zone, count) {
    viewer = { pid, zone, count: count || null, map: null, q: '' };
    $('#viewer').hidden = false;
    $('#viewer').dataset.built = '';
    if (zone === 'library' || (zone === 'hand' && pid !== S.you)) {
      const r = await act({ type: 'viewZone', playerId: pid, zone, count: count || undefined });
      if (r.pending) {
        toast(`Waiting for ${r.pending.waitingFor} to let you look…`);
        return closeViewer();
      }
      if (r.error || !r.private) return closeViewer();
      setPrivate(r.private.cards);
      // peeking: these exact cards stay in view; moving one away doesn't show the next card
      if (zone === 'library' && count && pid === S.you) viewer.peekIds = r.private.cards.map((c) => c.id);
    }
    renderViewer();
  }

  /** A private result arriving later (after the other player approved). */
  function openViewerPrivate(priv) {
    viewer = { pid: priv.playerId, zone: priv.zone, count: priv.cards.length || null, map: null, q: '', foreign: priv.playerId !== S.you };
    setPrivate(priv.cards);
    $('#viewer').hidden = false;
    $('#viewer').dataset.built = '';
    renderViewer();
  }

  function setPrivate(cards) {
    if (!viewer) return;
    viewer.cards = cards;
    viewer.map = Object.fromEntries(cards.map((c) => [c.id, c]));
  }

  async function refreshPrivateViewer() {
    if (!viewer || !viewer.map || viewer.refreshing || viewer.pid !== S.you) return;
    viewer.refreshing = true;
    const r = await session.act({ type: 'viewZone', playerId: viewer.pid, zone: viewer.zone, count: viewer.count || undefined, silent: true });
    if (viewer) {
      viewer.refreshing = false;
      if (r && r.private) {
        const cards = viewer.peekIds ? r.private.cards.filter((c) => viewer.peekIds.includes(c.id)) : r.private.cards;
        setPrivate(cards);
        drawViewerCards();
      }
    }
  }

  function closeViewer(shuffleFirst) {
    if (shuffleFirst) act({ type: 'shuffle' });
    viewer = null;
    $('#viewer').hidden = true;
  }

  let lastViewerVersion = -1;
  function renderViewer() {
    if (!viewer || !S) return;
    const p = playerById(viewer.pid);
    if (!p) return closeViewer();
    const v = $('#viewer');
    const mine = viewer.pid === S.you;
    const whose = mine ? 'Your' : `${p.name}'s`;
    const title =
      viewer.zone === 'library' ? (viewer.count ? `Top ${viewer.count} of ${whose.toLowerCase()} library` : `${whose} library`) : `${whose} ${viewer.zone}`;
    let foot = '';
    if (viewer.zone === 'library' && mine) {
      foot = viewer.count
        ? '<span class="muted small" style="flex:1">Top of library is first. Move cards where they go, or use Top/Bottom of library.</span><button class="btn" data-v="bottom">Shuffle to bottom</button><button class="btn" data-v="close">Done</button>'
        : '<button class="btn primary" data-v="shuffle">Shuffle &amp; close</button><button class="btn" data-v="close">Close without shuffling</button>';
    } else if (viewer.zone === 'library') foot = '<button class="btn" data-v="close">Done</button>';
    if (!v.dataset.built || v.dataset.title !== title) {
      v.innerHTML = `<div class="vh"><b></b><input class="vsearch" placeholder="Search name, type or rules text…" value="${esc(viewer.q)}">
        <button class="btn small ghost" data-v="close">✕</button></div>
        <div class="vb"></div>${foot ? `<div class="vf">${foot}</div>` : ''}`;
      v.dataset.built = '1';
      v.dataset.title = title;
      v.querySelector('.vsearch').addEventListener('input', (e) => {
        viewer.q = e.target.value;
        drawViewerCards();
      });
    }
    v.querySelector('.vh b').textContent = title;
    if (viewer.map && S.version !== lastViewerVersion) {
      lastViewerVersion = S.version;
      refreshPrivateViewer();
    }
    drawViewerCards();
  }

  /**
   * Search: first the cards whose NAME matches, then (after a gap) the cards whose
   * type line or rules text matches. Each group is alphabetical.
   */
  function searchGroups(cards, q) {
    q = q.trim().toLowerCase();
    if (!q) return null;
    const name = [];
    const other = [];
    for (const c of cards) {
      if (!c || c.hidden) continue;
      const n = `${c.name} ${c.backName || ''}`.toLowerCase();
      const t = `${c.typeLine || ''} ${c.backTypeLine || ''} ${c.oracle || ''} ${c.backOracle || ''}`.toLowerCase();
      if (n.includes(q)) name.push(c);
      else if (t.includes(q)) other.push(c);
    }
    const byName = (a, b) => a.name.localeCompare(b.name);
    return { name: name.sort(byName), other: other.sort(byName) };
  }

  function viewerCards() {
    if (!viewer) return [];
    if (viewer.map) return viewer.cards;
    const p = playerById(viewer.pid);
    const z = (p.zones[viewer.zone] || []).slice();
    return (viewer.zone === 'hand' ? z : z.reverse()).map((id) => S.cards[id]).filter(Boolean);
  }

  function drawViewerCards() {
    if (!viewer) return;
    const body = $('#viewer .vb');
    const cards = viewerCards();
    const groups = searchGroups(cards, viewer.q || '');
    let ids;
    if (groups) {
      ids = groups.name.map((c) => c.id);
      if (groups.name.length && groups.other.length) ids.push('gap:1');
      ids = ids.concat(groups.other.map((c) => c.id));
      if (!ids.length) ids = ['gap:none'];
    } else ids = cards.map((c) => c.id);
    reconcile(body, ids, (id, el) => {
      if (id.startsWith('gap:')) {
        if (!el || !el.classList.contains('vgap')) {
          el = document.createElement('div');
          el.className = 'vgap';
        }
        el.textContent = id === 'gap:none' ? 'Nothing matches.' : 'Type line / rules text matches';
        return el;
      }
      return cardEl(getCard(id), el && el.classList.contains('card') ? el : null, 'viewer');
    });
  }

  $('#viewer').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    if (b.dataset.v === 'bottom' && viewer && viewer.cards) {
      act({ type: 'libraryBottom', cardIds: viewer.cards.map((c) => c.id) });
      return closeViewer();
    }
    closeViewer(b.dataset.v === 'shuffle');
  });

  /* ======================================================= global clicks */

  document.addEventListener(
    'click',
    (e) => {
      if (!S || !mode) return;
      if (e.target.closest('#banners, #menu, .modal')) return;
      if (U.phone && e.target.closest('.pbf .card')) return; // phone battlefield handles its own taps
      if (modeClick(e.target)) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true,
  );

  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act]');
    if (!t || !S) return;
    if (U.phone && t.closest('.bfzone')) return; // tapped zones are handled by the phone gestures
    const pid = t.dataset.pid;
    switch (t.dataset.act) {
      case 'life':
        act({ type: 'life', playerId: pid, delta: Number(t.dataset.d) * (e.shiftKey ? 5 : 1) });
        break;
      case 'setlife':
        lifeDialog(pid);
        break;
      case 'copydeck':
        window.MTGDecks.copyDeckOf(pid);
        break;
      case 'out': {
        const m = me();
        if (!m) break;
        if (m.out) act({ type: 'setOut', value: false });
        else if (await confirmBox("You're out?", 'You stay at the table and can still chat and play around with your own cards (none of it goes in the log).', "I'm out", true)) act({ type: 'setOut', value: true });
        break;
      }
      case 'pc':
        act({ type: 'playerCounter', playerId: pid, name: t.dataset.name, delta: Number(t.dataset.d) });
        break;
      case 'pc-add': {
        const name = await askText('Add a player counter', 'poison', 'poison, energy, experience, rad…');
        if (name) act({ type: 'playerCounter', playerId: pid, name, delta: 1 });
        break;
      }
      case 'cmd':
        act({ type: 'cmdDamage', playerId: pid, sourceId: t.dataset.src, delta: Number(t.dataset.d) * (e.shiftKey ? 5 : 1) });
        break;
      case 'switch-opp': {
        const seats = seatOrder().filter((id) => id !== S.you);
        selectedOpp = seats[(seats.indexOf(selectedOpp) + 1) % seats.length];
        render();
        break;
      }
      case 'zone': {
        const p = playerById(pid);
        const zone = t.dataset.zone;
        if (zone === 'hand' && !p.handRevealed && pid !== S.you) return toast(`${p.name}'s hand is hidden.`);
        if (zone === 'library') {
          if (pid === S.you) return libraryClick(e.clientX, e.clientY);
          return showMenu(
            [
              { header: `${p.name}'s library (${p.libraryCount})` },
              { label: 'Look at the top X cards… (asks them)', fn: async () => { const n = await askNumber('How many?', 1); if (n) openViewer(pid, 'library', n); } },
              { label: 'Search it (asks them)', fn: () => openViewer(pid, 'library') },
            ],
            e.clientX,
            e.clientY,
          );
        }
        openViewer(pid, zone);
        break;
      }
      case 'phase':
        act({ type: 'setPhase', phase: Number(t.dataset.i) });
        break;
      default:
        break;
    }
  });

  // battlefield zones: click your library to draw, the others open; hold, then drag, to move one
  document.addEventListener('click', (e) => {
    if (zoneClickBlock) {
      zoneClickBlock = false;
      if (e.target.closest('.bfzone, .cmdtab')) return e.stopPropagation();
    }
    if (U.phone || e.target.closest('.card')) return; // the phone handles its own taps
    const slot = e.target.closest('.bfzone.mine [data-pile], .cmdtab.mine [data-pile]');
    if (!slot) return;
    if (slot.dataset.pile === 'library') libraryClick(e.clientX, e.clientY);
    else openViewer(S.you, slot.dataset.pile);
  });

  // pile clicks (library draws, others open viewer) on the empty slot
  $('#piles').addEventListener('click', (e) => {
    if (e.target.closest('.card')) return; // handled by pointerup
    const slot = e.target.closest('[data-pile]');
    if (!slot) return;
    if (slot.dataset.pile === 'library') libraryClick(e.clientX, e.clientY);
    else openViewer(S.you, slot.dataset.pile);
  });

  /* ============================================================ topbar */

  async function leaveGame() {
    if (session && session.isHost) {
      if (!(await confirmBox('Leave the game?', 'The game is saved in this browser. Your friends will be disconnected until you open it again from the lobby.', 'Leave'))) return;
      session.destroy();
    }
    location.href = location.pathname;
  }

  async function copyInvite() {
    const code = S ? S.id : '';
    const link = location.protocol.startsWith('http') ? `${location.origin}${location.pathname}?join=${code}` : null;
    // On phones, the share sheet sends the link without leaving this page (leaving pauses hosting)
    if (U.phone && link && navigator.share) {
      try {
        await navigator.share({ title: 'Join my MTG game', text: `Join my MTG game (code ${code})`, url: link });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(link || code);
      toast(link ? 'Invite link copied. Send it to your friends!' : `Game code ${code} copied. Friends enter it under "Join a friend's game".`);
    } catch {
      toast(`Game code: ${code}${link ? `  ·  link: ${link}` : ''}`);
    }
  }

  async function startGameClick() {
    if (await confirmBox('Start a new game?', "Everyone's deck is rebuilt and shuffled, life is reset, and everyone draws 7. Then everyone mulligans or keeps, and you roll a d20 for turn order.", 'Start'))
      act({ type: 'startGame' });
  }

  function toggleBoardView(e, to) {
    boardView = to || (boardView === 'grid' ? 'focus' : 'grid');
    Store.set(VIEW_KEY, boardView);
    for (const pid of Object.keys(views)) views[pid].auto = true;
    render();
    requestAnimationFrame(() => {
      for (const p of S.players) fitView(p.id);
    });
  }

  $('#btn-leave').addEventListener('click', leaveGame);
  $('#btn-code').addEventListener('click', copyInvite);
  $('#btn-deck').addEventListener('click', deckDialog);
  $('#btn-start').addEventListener('click', startGameClick);
  $('#btn-settings').addEventListener('click', settingsDialog);
  $('#btn-help').addEventListener('click', helpDialog);
  $('#btn-undo').addEventListener('click', () => act({ type: 'undo' }));
  $('#btn-grid').addEventListener('click', toggleBoardView);
  $('#btn-own').addEventListener('click', (e) => toggleBoardView(e, boardView === 'own' ? 'focus' : 'own'));
  $('#btn-log').addEventListener('click', () => {
    const g = $('#game');
    g.classList.toggle('no-log');
    try {
      localStorage.setItem('mtgtt.hideLog', g.classList.contains('no-log') ? '1' : '0');
    } catch {
      /* ignore */
    }
  });
  $('#btn-pass').addEventListener('click', () => act({ type: 'passTurn' }));
  $('#btn-token').addEventListener('click', () => tokenDialog(S.you));
  $('#btn-d20').addEventListener('click', () => act({ type: 'placeDie' }));
  $('#btn-rng').addEventListener('click', rngDialog);
  $('#btn-prolif').addEventListener('click', startProliferate);
  $('#btn-combat').addEventListener('click', () => act({ type: 'combatStart' }));
  enableGifDrop($('#sidebar'));
  $('#chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const i = $('#chat-input');
    if (i.value.trim()) act({ type: 'chat', text: i.value });
    i.value = '';
  });
  $('#status').classList.add('status-pill');

  /* ============================================================ keyboard */

  document.addEventListener('keydown', (e) => {
    if (U.phone || $('#game').hidden || !S) return;
    if (e.key === 'Escape') {
      hideMenu();
      if (mode) cancelMode();
      else if (viewer) closeViewer();
      return;
    }
    if (e.target.closest('input, textarea, select') || $('#modal-root').children.length || e.altKey) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      act({ type: 'undo' });
      return;
    }
    if (e.ctrlKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    const c = hoveredId && getCard(hoveredId);
    if ((k === 't' || k === ' ') && c && c.zone === 'battlefield') {
      e.preventDefault();
      act({ type: 'tap', cardId: c.id });
    } else if (k === 'f' && c && c.backImg) act({ type: 'flip', cardId: c.id });
    else if (k === 'd') act({ type: 'draw', n: 1 });
    else if (k === 'u') act({ type: 'untapAll' });
    else if (k === 'enter') {
      e.preventDefault();
      $('#chat-input').focus();
    }
  });

  window.addEventListener('resize', () => S && !U.phone && renderHandAndPiles(me()));

  /* ========================================================= shared API */

  const U = {
    phone: false,
    session: null,
    status: null,
    get S() {
      return S;
    },
    get mode() {
      return mode;
    },
    get firstState() {
      return firstState;
    },
    views,
    renderHooks,
    $, $$, esc, clamp, sign, large, toast, dialog, askNumber, askText, confirmBox,
    act, me, playerById, getCard, seatOrder, render, reconcile, cardEl, cardInner, faceBadges, summaryHTML, scryfallUrl,
    cardMenu, libraryMenu, zoneBulkMenu, handMenu, showMenu, hideMenu,
    countersDialog, ptDialog, effectsDialog, tokenDialog, deckDialog, deckColor, settingsDialog, helpDialog,
    openViewer, closeViewer, renderLog, startProliferate, startAttach, cancelMode, finishMode, modeClick,
    dieEl, animateDie, trackFlick, randomFlick, D20_SVG,
    leaveGame, copyInvite, startGameClick, playFromHand, resolveStack, isLandCard, handIndexAt, isEquipLike,
    E, zoneEl, paneLayout, fitTray, fitView, viewCenter, cardsBox, openCounterPanel, closeCounterPanel, libraryClick, revealDialog,
    ICONS, setSavedClickTap, backHTML, effectsDialog, savedDecks, saveDecks, rememberDeck, downloadJSON, FX_KEY, enableGifDrop, rngDialog, inkFor, isCreatureNow, pileMoveDialog, copiesDialog, combatCardW, stackDrop, stackInfo, makeWiggle, isStackable, lifeDialog, turnLabel, turnElapsed, dieColor, editCardDialog, taxDialog, winBanner,
    combatInfo, combatColumnHTML, combatTargetsHTML, combatBarHTML, combatDrop, combatDefenders, cardHTML, DEFAULT_Z, combatClick, setCombatDef, currentCombatDef, switchCombatDef,
  };
  window.MTGUI = U;

  /* =============================================================== boot */

  setupLobby();
  window.addEventListener('DOMContentLoaded', () => {
    const q = new URLSearchParams(location.search);
    if (q.get('host')) startHost(q.get('host').toUpperCase());
    else if (q.get('join')) startJoin(q.get('join').toUpperCase());
    else showLobby();
  });
})();
