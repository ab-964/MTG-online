/**
 * Networking + saving.
 *
 * The HOST's browser keeps the real game state and saves it in that browser's
 * storage after every change. Friends connect straight to the host's browser
 * over WebRTC (via PeerJS). Nothing listens on a port on anyone's PC: the
 * PeerJS cloud service only helps the two browsers find each other.
 */
(function (root) {
  'use strict';

  const E = root.MTGEngine;
  const PEER_PREFIX = 'mtg-tabletop-v1-';
  const GAME_KEY = 'mtgtt.game.';
  const SEAT_KEY = 'mtgtt.seat.';
  const MAX_GIF_CHARS = 2800000; // ~2 MB GIF

  /* ------------------------------------------------------------ storage */

  const Store = {
    get(key) {
      try {
        const v = localStorage.getItem(key);
        return v ? JSON.parse(v) : null;
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        console.error('Save failed', e);
        return false;
      }
    },
    remove(key) {
      try {
        localStorage.removeItem(key);
      } catch {
        /* ignore */
      }
    },
    keys(prefix) {
      const out = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(prefix)) out.push(k);
        }
      } catch {
        /* ignore */
      }
      return out;
    },
    loadGame: (code) => Store.get(GAME_KEY + code),
    saveGame: (g) => Store.set(GAME_KEY + g.id, g),
    deleteGame: (code) => Store.remove(GAME_KEY + code),
    listGames() {
      return Store.keys(GAME_KEY)
        .map((k) => Store.get(k))
        .filter((g) => g && g.id)
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    },
    // one seat per game code + player name, so two tabs in one browser can be different players
    seatKey: (code, name) => `${SEAT_KEY}${code}${name ? `.${String(name).toLowerCase()}` : ''}`,
    getSeat: (code, name) => Store.get(Store.seatKey(code, name)) || (name ? null : Store.get(SEAT_KEY + code)),
    setSeat: (code, name, seat) => Store.set(Store.seatKey(code, name), seat),
    /** Recent games on this device (hosted or joined), newest first. */
    history() {
      let list = Store.get('mtgtt.history');
      if (!Array.isArray(list)) {
        // first time: build it from the games this device already knows about
        list = Store.keys(SEAT_KEY)
          .map((k) => ({ code: k.slice(SEAT_KEY.length).split('.')[0], ...(Store.get(k) || {}) }))
          .filter((x) => x.code && !Store.loadGame(x.code))
          .map((x) => ({ code: x.code, gameName: x.gameName || x.code, host: '', role: 'guest', name: x.name || '', at: x.joinedAt || 0 }))
          .concat(Store.listGames().map((g) => {
            const hp = g.players.find((pl) => pl.id === g.hostPlayerId);
            return { code: g.id, gameName: g.name, host: hp ? hp.name : '', role: 'host', name: hp ? hp.name : '', at: g.updatedAt || 0 };
          }))
          .sort((a, b) => b.at - a.at)
          .slice(0, 12);
        Store.set('mtgtt.history', list);
      }
      return list.filter((h) => h && h.code);
    },
    addHistory(entry) {
      const list = Store.history().filter((h) => h.code !== entry.code || h.role !== entry.role);
      list.unshift({ ...entry, at: Date.now() });
      Store.set('mtgtt.history', list.slice(0, 12));
    },
  };

  const peerIdFor = (code) => PEER_PREFIX + String(code).toLowerCase();

  function friendlyPeerError(err) {
    switch (err && err.type) {
      case 'browser-incompatible':
        return 'This browser does not support direct connections (WebRTC). Try Chrome, Edge or Firefox.';
      case 'network':
      case 'server-error':
      case 'socket-error':
      case 'socket-closed':
        return 'Lost contact with the connection service. Retrying…';
      case 'unavailable-id':
        return 'This game seems to be open in another tab or window. Close it there (or wait a few seconds) and it will retry.';
      default:
        return (err && err.message) || 'Connection problem.';
    }
  }

  /* ---------------------------------------------------------------- host */

  const UNDO_LABEL = {
    move: 'moving a card', position: 'moving a card', tap: 'tapping', untapAll: 'untapping', draw: 'drawing', mill: 'milling', exileTop: 'exiling',
    life: 'a life change', setLife: 'a life change', playerCounter: 'a counter change', cmdDamage: 'commander damage', cardCounter: 'a counter change',
    flip: 'transforming', faceDown: 'turning a card face down', note: 'a note', createToken: 'making tokens', clone: 'copying a card',
    setPtMod: 'a P/T bonus', setEffects: 'an effect change', attach: 'attaching', unattach: 'unattaching', proliferate: 'proliferating',
    moveZone: 'moving cards', passTurn: 'passing the turn', setPhase: 'changing phase', keep: 'keeping a hand', loadDeck: 'loading a deck',
  };

  class HostSession {
    constructor(game, { onState, onStatus, onMessage }) {
      this.game = E.upgradeGame(game);
      this.gifs = {}; // GIFs from the chat, this session only
      this.selfImgs = new Set();
      this.onState = onState;
      this.onStatus = onStatus;
      this.onMessage = onMessage || (() => {});
      this.history = []; // undo snapshots (kept in memory only)
      this.conns = new Set();
      this.saveTimer = null;
      this.retryTimer = null;
      this.destroyed = false;
      this.isHost = true;
      window.addEventListener('beforeunload', () => this.saveNow());
    }

    get playerId() {
      return this.game.hostPlayerId;
    }

    start() {
      this.publish();
      this.openPeer();
      // Phones pause hidden pages (locking the screen, switching apps to send the invite).
      // When the page comes back, reconnect to the connection service straight away.
      this.onVisible = () => {
        if (document.hidden || this.destroyed) return;
        this.keepAwake();
        const p = this.peer;
        if (!p || p.destroyed) this.openPeer();
        else if (p.disconnected) {
          try {
            p.reconnect();
          } catch {
            this.openPeer();
          }
        }
        this.publish();
      };
      document.addEventListener('visibilitychange', this.onVisible);
      window.addEventListener('pageshow', this.onVisible);
      this.keepAwake();
      // heartbeat so friends notice quickly if this page closes
      this.pingTimer = setInterval(() => {
        for (const c of this.conns) if (c.open) try { c.send({ type: 'ping' }); } catch { /* ignore */ }
      }, 5000);
    }

    openPeer() {
      if (this.destroyed) return;
      if (typeof Peer === 'undefined') {
        this.onStatus({ level: 'bad', text: "Couldn't load the connection library (PeerJS). Check your internet and reload." });
        return;
      }
      this.onStatus({ level: 'warn', text: 'Opening game for friends…' });
      const hp = this.game.players.find((pl) => pl.id === this.game.hostPlayerId);
      Store.addHistory({ code: this.game.id, gameName: this.game.name, host: hp ? hp.name : '', role: 'host', name: hp ? hp.name : '' });
      const peer = new Peer(peerIdFor(this.game.id), { debug: 1 });
      this.peer = peer;
      peer.on('open', () => this.status());
      peer.on('connection', (conn) => this.attach(conn));
      peer.on('disconnected', () => {
        if (this.destroyed || peer.destroyed) return;
        this.onStatus({ level: 'warn', text: 'Reconnecting to the connection service…' });
        setTimeout(() => !peer.destroyed && peer.reconnect(), 2000);
      });
      peer.on('error', (err) => {
        this.onStatus({ level: 'warn', text: friendlyPeerError(err) });
        if (['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
          try {
            peer.destroy();
          } catch {
            /* ignore */
          }
          clearTimeout(this.retryTimer);
          this.retryTimer = setTimeout(() => this.openPeer(), err.type === 'unavailable-id' ? 5000 : 3000);
        }
      });
    }

    /** Ask the phone not to dim / lock while this page hosts the game (where supported). */
    async keepAwake() {
      try {
        if (!navigator.wakeLock || document.hidden || (this.wakeLock && !this.wakeLock.released)) return;
        this.wakeLock = await navigator.wakeLock.request('screen');
      } catch {
        /* not supported or not allowed: fine */
      }
    }

    status() {
      const friends = [...this.conns].filter((c) => c.playerId).length;
      this.onStatus({
        level: 'good',
        text: friends ? `Hosting · ${friends} friend${friends === 1 ? '' : 's'} connected` : 'Hosting · waiting for friends',
      });
    }

    attach(conn) {
      conn.on('open', () => this.conns.add(conn));
      conn.on('data', (msg) => this.handle(conn, msg));
      const gone = () => {
        if (!this.conns.has(conn)) return;
        this.conns.delete(conn);
        this.status();
        this.publish();
      };
      conn.on('close', gone);
      conn.on('error', gone);
    }

    handle(conn, msg) {
      if (!msg || typeof msg !== 'object') return;
      const g = this.game;
      if (msg.type === 'hello') {
        let player = msg.token ? g.players.find((p) => p.token === msg.token && p.id !== g.hostPlayerId) : null;
        if (!player) {
          if (!msg.name) return conn.send({ type: 'need-name' });
          try {
            const r = E.joinGame(g, msg.name);
            player = r.player;
            if (player.id === g.hostPlayerId) {
              return conn.send({ type: 'join-error', error: 'That name is taken by the host. Pick another name.' });
            }
            if (!r.rejoined) this.changed();
          } catch (e) {
            return conn.send({ type: 'join-error', error: e.message });
          }
        }
        conn.playerId = player.id;
        this.conns.add(conn);
        const hostP = g.players.find((pl) => pl.id === g.hostPlayerId);
        conn.send({ type: 'welcome', playerId: player.id, token: player.token, name: player.name, gameName: g.name, hostName: hostP ? hostP.name : '' });
        this.status();
        this.publish();
        return;
      }
      if (msg.type === 'action') {
        const player = conn.playerId && g.players.find((p) => p.id === conn.playerId);
        if (!player) return conn.send({ type: 'result', reqId: msg.reqId, error: 'You are no longer in this game.' });
        const res = this.apply(player, msg.action);
        conn.send({ type: 'result', reqId: msg.reqId, ...res });
      }
    }

    apply(player, action) {
      if (!action || typeof action !== 'object') return { error: 'Bad action.' };
      if (action.type === 'chat' && action.gifData) {
        // GIFs dropped into the chat live only for this session (too big to save with the game)
        const data = String(action.gifData);
        if (data.length > MAX_GIF_CHARS || !/^data:image\/(gif|webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(data)) return { error: 'That GIF is too big (about 2 MB at most).' };
        const id = E.rid(5);
        this.gifs[id] = data;
        action = { type: 'chat', text: action.text || '', gif: `gif:${id}` };
      }
      if (action.type === 'removePlayer' && player.id !== this.game.hostPlayerId) return { error: 'Only the host can remove players.' };
      if (action.type === 'undo') return this.requestUndo(player);
      const snap = JSON.stringify(this.game);
      try {
        const r = E.applyAction(this.game, player, action) || {};
        if (r.undoApproved) {
          this.changed();
          return this.doUndo(r.requesterId);
        }
        const type = r.appliedType || action.type;
        const by = r.appliedBy || player.id;
        const recordable = !r.noChange && !r.pendingRequest && !r.denied && !['chat', 'react', 'cancelRequest', 'viewZone', 'closeSetup', 'setColor', 'setPlayerColor', 'setAutoStack', 'highlight'].includes(type) && !(action.type === 'respond' && !r.appliedType);
        if (recordable) {
          this.history.push(E.UNDO_BARRIERS.has(type) ? { barrier: true, actorId: by, type } : { snap, actorId: by, type });
          if (this.history.length > 40) this.history.shift();
        }
        if (!r.noChange) this.changed();
        if (r.privateFor && r.private) this.deliver(r.privateFor, { type: 'private', private: r.private });
        if (r.notify) this.deliver(r.notify.to, { type: 'notify', text: r.notify.text });
        if (r.effectsSaved) this.deliver(r.effectsSaved.owner, { type: 'effects', ...r.effectsSaved });
        return {
          ok: true,
          private: r.privateFor ? null : r.private || null,
          pending: r.pendingRequest ? { id: r.pendingRequest, waitingFor: r.waitingFor } : null,
        };
      } catch (e) {
        if (e instanceof E.GameError) return { error: e.message };
        console.error(e);
        return { error: 'Something went wrong: ' + e.message };
      }
    }

    /** Send a one-off message to one player (host included). */
    deliver(playerId, msg) {
      if (playerId === this.game.hostPlayerId) return this.onMessage(msg);
      for (const c of this.conns) if (c.playerId === playerId && c.open) try { c.send(msg); } catch { /* ignore */ }
    }

    requestUndo(player) {
      const top = this.history[this.history.length - 1];
      if (!top) return { error: 'Nothing to undo.' };
      if (top.barrier) return { error: "Can't undo past a shuffle, mulligan or dice roll." };
      const owner = this.game.players.find((p) => p.id === top.actorId);
      if (owner && owner.id !== player.id) {
        try {
          const r = E.createRequest(this.game, player, owner.id, { type: 'undo' });
          this.changed();
          return { ok: true, pending: { id: r.pendingRequest, waitingFor: r.waitingFor } };
        } catch (e) {
          return { error: e.message };
        }
      }
      return this.doUndo(player.id);
    }

    doUndo(byId) {
      const top = this.history[this.history.length - 1];
      if (!top || top.barrier) return { error: 'Nothing to undo.' };
      this.history.pop();
      const restored = JSON.parse(top.snap);
      restored.requests = [];
      restored.version = this.game.version;
      const by = restored.players.find((p) => p.id === byId) || this.game.players.find((p) => p.id === byId);
      restored.log.push({ id: restored.nextLogId++, t: Date.now(), kind: 'warn', text: `${by ? by.name : 'Someone'} undid ${UNDO_LABEL[top.type] || top.type}.` });
      this.game = restored;
      this.changed();
      return { ok: true };
    }

    /** Actions made by the host themself. */
    async act(action) {
      const player = this.game.players.find((p) => p.id === this.game.hostPlayerId);
      if (!player) return { error: 'You are not seated in this game.' };
      return this.apply(player, action);
    }

    changed() {
      this.game.version++;
      this.game.updatedAt = Date.now();
      this.scheduleSave();
      this.publish();
    }

    connectedIds() {
      const s = new Set([this.game.hostPlayerId]);
      for (const c of this.conns) if (c.playerId && c.open) s.add(c.playerId);
      return s;
    }

    publish() {
      const ids = this.connectedIds();
      for (const c of this.conns) {
        if (!c.playerId || !c.open) continue;
        try {
          const view = E.viewFor(this.game, c.playerId, ids);
          const imgs = this.newImages(view, (c.sentImgs = c.sentImgs || new Set()));
          if (imgs) c.send({ type: 'images', images: imgs });
          c.send({ type: 'state', view });
        } catch (e) {
          console.warn('send failed', e);
        }
      }
      const mine = E.viewFor(this.game, this.game.hostPlayerId, ids);
      const imgs = this.newImages(mine, this.selfImgs);
      if (imgs) this.onMessage({ type: 'images', images: imgs });
      this.onState(mine);
    }

    /** Uploaded pictures / GIFs a view refers to that this player hasn't been sent yet. */
    newImages(view, sent) {
      let out = null;
      const want = (ref) => {
        if (typeof ref !== 'string' || sent.has(ref)) return;
        const data = ref.startsWith('upl:') ? (this.game.images || {})[ref.slice(4)] : ref.startsWith('gif:') ? this.gifs[ref.slice(4)] : null;
        if (!data) return;
        sent.add(ref);
        (out = out || {})[ref] = data;
      };
      for (const c of Object.values(view.cards)) {
        want(c.img);
        want(c.backImg);
      }
      for (const e of view.log) if (e.gif) want(e.gif);
      for (const u of view.myDeckImgs || []) want(u); // your own deck's pictures, ready before you draw them
      for (const p of view.players) if (p.sleeve) want(p.sleeve.backImg);
      return out;
    }

    scheduleSave() {
      clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(() => this.saveNow(), 300);
    }

    saveNow() {
      clearTimeout(this.saveTimer);
      // uploaded pictures go in the roomy database; the rest of the game in the quick little store
      const imgs = this.game.images || {};
      const lib = typeof window !== 'undefined' ? window.MTGLibrary : null;
      const toSave = lib ? { ...this.game, images: {} } : this.game;
      if (!Store.saveGame(toSave)) this.onStatus({ level: 'bad', text: 'Could not save the game in this browser (storage full or blocked).' });
      const sig = Object.keys(imgs).sort().join(',');
      if (lib && sig !== this.imgSig) {
        this.imgSig = sig;
        lib.saveGameImages(this.game.id, imgs).catch(() => this.onStatus({ level: 'bad', text: "Could not save this game's pictures (storage full?)." }));
      }
    }

    destroy() {
      this.destroyed = true;
      if (this.onVisible) {
        document.removeEventListener('visibilitychange', this.onVisible);
        window.removeEventListener('pageshow', this.onVisible);
      }
      try {
        if (this.wakeLock) this.wakeLock.release();
      } catch {
        /* ignore */
      }
      this.saveNow();
      clearTimeout(this.retryTimer);
      clearInterval(this.pingTimer);
      if (this.peer) this.peer.destroy();
    }
  }

  /* --------------------------------------------------------------- guest */

  class GuestSession {
    constructor(code, name, { onState, onStatus, onNeedName, onJoinError, onMessage }) {
      this.onMessage = onMessage || (() => {});
      this.code = String(code).toUpperCase();
      this.name = name;
      this.onState = onState;
      this.onStatus = onStatus;
      this.onNeedName = onNeedName;
      this.onJoinError = onJoinError;
      this.pending = new Map();
      this.reqId = 1;
      this.conn = null;
      this.destroyed = false;
      this.isHost = false;
      this.playerId = (Store.getSeat(this.code, name) || {}).playerId || null;
    }

    start() {
      if (typeof Peer === 'undefined') {
        this.onStatus({ level: 'bad', text: "Couldn't load the connection library (PeerJS). Check your internet and reload." });
        return;
      }
      this.onStatus({ level: 'warn', text: 'Connecting…' });
      if (!this.watchdog) {
        // If the host page closes without a clean goodbye, notice within ~15s and reconnect.
        this.watchdog = setInterval(() => {
          if (this.conn && this.conn.open && Date.now() - (this.lastSeen || 0) > 15000) {
            this.onStatus({ level: 'bad', text: 'Lost connection to the host. Reconnecting…' });
            try { this.conn.close(); } catch { /* ignore */ }
            this.failPending('Lost connection to the host.');
            this.retry(1000);
          }
        }, 3000);
      }
      this.peer = new Peer({ debug: 1 });
      this.peer.on('open', () => this.connect());
      this.peer.on('disconnected', () => {
        if (!this.destroyed && !this.peer.destroyed) setTimeout(() => this.peer.reconnect(), 2000);
      });
      this.peer.on('error', (err) => {
        if (err.type === 'peer-unavailable') {
          this.onStatus({ level: 'bad', text: `The host isn't online right now (game ${this.code}). Waiting for them to open the game…` });
          this.retry(4000);
        } else {
          this.onStatus({ level: 'warn', text: friendlyPeerError(err) });
          if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
            this.retry(4000, true);
          }
        }
      });
    }

    retry(ms, newPeer = false) {
      if (this.destroyed) return;
      clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => {
        if (newPeer) {
          try {
            this.peer.destroy();
          } catch {
            /* ignore */
          }
          this.start();
        } else if (this.peer && this.peer.open) this.connect();
        else if (this.peer && !this.peer.destroyed) this.peer.reconnect();
      }, ms);
    }

    connect() {
      if (this.destroyed) return;
      if (this.conn) {
        try {
          this.conn.close();
        } catch {
          /* ignore */
        }
      }
      const conn = this.peer.connect(peerIdFor(this.code), { reliable: true });
      this.conn = conn;
      clearTimeout(this.openTimer);
      // The host's code can be registered while their device can't actually answer
      // (a phone with the screen off, or a network that blocks direct links). Don't wait forever.
      this.openTimer = setTimeout(() => {
        if (this.conn !== conn || conn.open || this.destroyed) return;
        this.attempts = (this.attempts || 0) + 1;
        this.onStatus({
          level: 'bad',
          text:
            this.attempts < 2
              ? 'Still trying to reach the host…'
              : "Can't reach the host's device. If they're on a phone, the game needs to stay open on their screen. Retrying…",
        });
        try {
          conn.close();
        } catch {
          /* ignore */
        }
        // every few tries start completely fresh (new connection service session)
        this.retry(1500, this.attempts % 3 === 0);
      }, 12000);
      conn.on('open', () => {
        clearTimeout(this.openTimer);
        this.attempts = 0;
        this.lastSeen = Date.now();
        const seat = Store.getSeat(this.code, this.name) || {};
        conn.send({ type: 'hello', token: seat.token || null, name: this.name || seat.name || null });
      });
      conn.on('data', (msg) => this.handle(msg));
      conn.on('close', () => {
        if (this.conn !== conn || this.destroyed) return;
        this.onStatus({ level: 'bad', text: 'Lost connection to the host. Reconnecting…' });
        this.failPending('Lost connection to the host.');
        this.retry(2500);
      });
      conn.on('error', () => {
        /* close handler deals with it */
      });
    }

    handle(msg) {
      if (!msg || typeof msg !== 'object') return;
      this.lastSeen = Date.now();
      switch (msg.type) {
        case 'ping':
          break;
        case 'welcome':
          this.playerId = msg.playerId;
          this.name = msg.name;
          Store.setSeat(this.code, msg.name, { token: msg.token, name: msg.name, playerId: msg.playerId, gameName: msg.gameName, joinedAt: Date.now() });
          Store.addHistory({ code: this.code, gameName: msg.gameName || this.code, host: msg.hostName || '', role: 'guest', name: msg.name });
          this.onStatus({ level: 'good', text: 'Connected to host' });
          break;
        case 'need-name':
          this.onNeedName && this.onNeedName();
          break;
        case 'join-error':
          this.onJoinError && this.onJoinError(msg.error);
          break;
        case 'state':
          this.onState(msg.view);
          break;
        case 'private':
        case 'notify':
        case 'effects':
        case 'images':
          this.onMessage(msg);
          break;
        case 'result': {
          const p = this.pending.get(msg.reqId);
          if (p) {
            this.pending.delete(msg.reqId);
            clearTimeout(p.timer);
            p.resolve(msg);
          }
          break;
        }
        default:
          break;
      }
    }

    setName(name) {
      this.name = name;
      if (this.conn && this.conn.open) this.conn.send({ type: 'hello', token: null, name });
    }

    act(action) {
      return new Promise((resolve) => {
        if (!this.conn || !this.conn.open) return resolve({ error: "You're not connected to the host right now." });
        const reqId = this.reqId++;
        const timer = setTimeout(() => {
          this.pending.delete(reqId);
          resolve({ error: 'The host took too long to respond.' });
        }, 15000);
        this.pending.set(reqId, { resolve, timer });
        this.conn.send({ type: 'action', reqId, action });
      });
    }

    failPending(error) {
      for (const [id, p] of this.pending) {
        clearTimeout(p.timer);
        p.resolve({ error });
        this.pending.delete(id);
      }
    }

    destroy() {
      this.destroyed = true;
      clearTimeout(this.retryTimer);
      clearTimeout(this.openTimer);
      clearInterval(this.watchdog);
      if (this.peer) this.peer.destroy();
    }
  }

  root.MTGNet = { Store, HostSession, GuestSession };
})(window);
