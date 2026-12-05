/**
 * Game state + actions (runs in the HOST's browser).
 *
 * This is a "tabletop" model: the host tracks where every card is and who
 * can see it, but does NOT enforce Magic rules. Players move cards themselves.
 *
 * Works in the browser (window.MTGEngine) and in Node (for tests).
 */
(function (root) {
'use strict';

const cryptoApi = (typeof globalThis !== 'undefined' && globalThis.crypto) || require('crypto').webcrypto;
function randomInt(max) {
  // unbiased random integer in [0, max)
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  let x;
  do { cryptoApi.getRandomValues(buf); x = buf[0]; } while (x >= limit);
  return x % max;
}
function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  cryptoApi.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

const PHASES = ['Untap', 'Upkeep', 'Draw', 'Main 1', 'Combat', 'Main 2', 'End'];
const PLAYER_ZONES = ['library', 'hand', 'graveyard', 'exile', 'command', 'battlefield'];
const PUBLIC_ZONES = new Set(['graveyard', 'exile', 'command', 'battlefield', 'stack', 'reveal']);
const COLORS = ['#e05252', '#4f8fe0', '#4caf6a', '#d6a531'];
const MAX_PLAYERS = 4;
const MAX_DECK_CARDS = 300;
const TABLE_W = 6000; // a big, limited plane: put cards anywhere
const TABLE_H = 4000;
const PLANE_V = 3;
const CARD_W = 100;
const CARD_H = 140;
const LOG_LIMIT = 400;
const RNG_ANIM_MS = 1400;
const REACTIONS = ['😠', '😂', '🖕', '😭', '😨', '💀', '👍', '😈', '🫰', '😛'];

const rid = (bytes = 6) => randomHex(bytes);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Short, easy-to-read room code like "K7QZ4M". */
const makeCode = (n = 6) => Array.from({ length: n }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');

class GameError extends Error {}
const fail = (msg) => { throw new GameError(msg); };

/* ---------------------------------------------------------------- helpers */

function fmtDuration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${sec}s`;
  return `${sec}s`;
}

/** Shuffle a player's library and bump a counter so everyone sees the shuffle animation. */
function shuffleLibrary(p) {
  shuffle(p.zones.library);
  p.shuffleSeq = (p.shuffleSeq || 0) + 1;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const str = (v, max = 100) => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v, min, max, dflt) => {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(min, Math.min(max, n));
};
const num = (v, min, max, dflt) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(min, Math.min(max, n));
};
const SCRYFALL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UPLOAD_REF = /^upl:[0-9a-f]{6,16}$/; // a picture someone uploaded, kept in game.images
/** Custom art linked from Google Drive (MPCFill uses Drive file ids). */
const DRIVE_IMG = /^https:\/\/(drive\.google\.com\/thumbnail\?id=[\w-]{10,90}(&sz=w\d{2,4})?|lh3\.googleusercontent\.com\/d\/[\w-]{10,90}(=w\d{2,4})?)$/;
const safeImg = (u) =>
  typeof u === 'string' && ((u.startsWith('https://cards.scryfall.io/') && u.length < 300) || UPLOAD_REF.test(u) || DRIVE_IMG.test(u)) ? u : null;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const IMAGE_DATA = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 320000;
/** GIFs from these sites can be dragged into the chat as links. */
const GIF_HOSTS = /^https:\/\/(media\d*\.giphy\.com|i\.giphy\.com|media\.tenor\.com|c\.tenor\.com|i\.imgur\.com)\/[^\s"'<>]+$/i;
/** Store an uploaded picture; returns its "upl:…" reference (the same picture is stored once). */
function storeImage(game, data) {
  if (typeof data !== 'string' || data.length > MAX_IMAGE_CHARS || !IMAGE_DATA.test(data)) fail('That picture is too big or not an image.');
  game.images = game.images || {};
  for (const [id, d] of Object.entries(game.images)) if (d === data) return `upl:${id}`;
  if (Object.keys(game.images).length >= 600) tidyImages(game);
  if (Object.keys(game.images).length >= 600) fail('Too many uploaded pictures in this game.');
  const id = rid(5);
  game.images[id] = data;
  return `upl:${id}`;
}
/** Forget uploaded pictures that no card, deck or sleeve uses any more. */
function tidyImages(game) {
  if (!game.images) return;
  const used = new Set();
  const see = (u) => {
    if (typeof u === 'string' && UPLOAD_REF.test(u)) used.add(u.slice(4));
  };
  for (const c of Object.values(game.cards)) {
    see(c.img);
    see(c.backImg);
  }
  for (const p of game.players) {
    for (const t of (p.deck && p.deck.cards) || []) {
      see(t.img);
      see(t.backImg);
    }
    if (p.sleeve) see(p.sleeve.backImg);
  }
  for (const id of Object.keys(game.images)) if (!used.has(id)) delete game.images[id];
}
/**
 * A deck from the deck editor can carry its own pictures: `uploads` maps a key to image data,
 * and cards/sleeves refer to them as "local:<key>". Store them and swap in the game references.
 */
function resolveDeckUploads(game, deck) {
  const ups = deck && deck.uploads && typeof deck.uploads === 'object' ? deck.uploads : {};
  const keys = Object.keys(ups).slice(0, 300);
  const map = {};
  for (const k of keys) map[`local:${k}`] = storeImage(game, ups[k]);
  const swap = (u) => (typeof u === 'string' && u.startsWith('local:') ? map[u] || null : u);
  const cards = (Array.isArray(deck.cards) ? deck.cards : []).map((t) => (t && typeof t === 'object' ? { ...t, img: swap(t.img), backImg: swap(t.backImg) } : t));
  let sleeve = null;
  if (deck.sleeve && typeof deck.sleeve === 'object') {
    const b = swap(deck.sleeve.back);
    sleeve = {
      backColor: HEX_COLOR.test(deck.sleeve.back || '') ? deck.sleeve.back.toLowerCase() : null,
      backImg: safeImg(b),
      inner: HEX_COLOR.test(deck.sleeve.inner || '') ? deck.sleeve.inner.toLowerCase() : null,
    };
    if (!sleeve.backColor && !sleeve.backImg && !sleeve.inner) sleeve = null;
  }
  return { cards, sleeve };
}
const safeScryfallUrl = (u) => (typeof u === 'string' && u.startsWith('https://scryfall.com/') && u.length < 400 ? u : null);

/** Build a Scryfall image URL straight from a card's Scryfall id. */
function imageFromId(id, face = 'front', size = 'normal') {
  if (!SCRYFALL_ID.test(id || '')) return null;
  id = id.toLowerCase();
  return `https://cards.scryfall.io/${size}/${face}/${id[0]}/${id[1]}/${id}.jpg`;
}

/** Parse "2/3" style power/toughness. Non-numbers (like *) come back as null. */
function parsePT(pt) {
  const m = /^\s*([^/]+)\/([^/]+)\s*$/.exec(pt || '');
  if (!m) return null;
  const n = (v) => (/^[+-]?\d+$/.test(v.trim()) ? Number(v) : null);
  return { p: n(m[1]), t: n(m[2]), rawP: m[1].trim(), rawT: m[2].trim() };
}
const sign = (n) => (n >= 0 ? `+${n}` : `${n}`);

/**
 * Deterministic dice physics so every player sees the same bounce.
 * Units are "table units"; returns frames [[x, y, rotationDeg], ...] at 60 fps.
 */
function simulateDie(sx, sy, vx, vy, W, H, size = 70, x0 = 0, y0 = 0) {
  // work in region-local coordinates, convert back when recording frames
  let x = sx - x0;
  let y = sy - y0;
  let sp = Math.hypot(vx, vy);
  if (sp < 1) { vx = 400; vy = -300; sp = 500; }
  if (sp < 450) { vx *= 450 / sp; vy *= 450 / sp; }
  if (sp > 4500) { vx *= 4500 / sp; vy *= 4500 / sp; }
  let rot = 0;
  let vr = (vx - vy) * 0.9;
  const frames = [];
  for (let i = 0; i < 360; i++) {
    x += vx / 60;
    y += vy / 60;
    if (x < 0) { x = -x; vx = -vx * 0.75; vr = -vr * 0.8; }
    if (x > W - size) { x = 2 * (W - size) - x; vx = -vx * 0.75; vr = -vr * 0.8; }
    if (y < 0) { y = -y; vy = -vy * 0.75; vr = -vr * 0.8; }
    if (y > H - size) { y = 2 * (H - size) - y; vy = -vy * 0.75; vr = -vr * 0.8; }
    x = Math.max(0, Math.min(W - size, x));
    y = Math.max(0, Math.min(H - size, y));
    vx *= 0.962; vy *= 0.962; vr *= 0.955;
    rot += vr / 60;
    frames.push([Math.round((x + x0) * 10) / 10, Math.round((y + y0) * 10) / 10, Math.round(rot * 10) / 10]);
    if (i > 40 && Math.hypot(vx, vy) < 12) break;
  }
  return frames;
}
/** The patch of battlefield a die bounces around in (so it doesn't fly across the whole plane). */
function dieRegion(x, y) {
  const w = 900;
  const h = 560;
  return { x0: Math.max(0, Math.min(TABLE_W - w, x - w / 2)), y0: Math.max(0, Math.min(TABLE_H - h, y - h / 2)), w, h };
}
const TRAY_W = 900;
const TRAY_H = 420;

function getPlayer(game, id) {
  return game.players.find((p) => p.id === id) || null;
}
function needPlayer(game, id) {
  return getPlayer(game, id) || fail('That player is not in this game.');
}
function needCard(game, id) {
  return game.cards[id] || fail('That card no longer exists.');
}

function addLog(game, text, extra = {}) {
  game.log.push({ id: game.nextLogId++, t: Date.now(), text, ...extra });
  if (game.log.length > LOG_LIMIT) game.log.splice(0, game.log.length - LOG_LIMIT);
}

/* ----------------------------------------------------------- game setup */

function createGame({ name, format } = {}) {
  const fmt = format === 'standard' ? 'standard' : 'commander';
  return {
    id: makeCode(),
    name: str(String(name || '').trim(), 60) || 'MTG Game',
    format: fmt,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    version: 0,
    settings: { startingLife: fmt === 'commander' ? 40 : 20, autoUntap: true, autoDraw: true },
    players: [],
    cards: {},
    stack: [],
    turn: { active: null, number: 1, phase: 0 },
    order: [], // turn order (player ids), set by the opening d20 roll
    setup: null, // opening mulligan / roll-for-turn-order state
    dice: {}, // d20s sitting on battlefields
    requests: [], // permission requests waiting for an answer
    combat: null, // current combat (attackers, blockers, damage modifiers)
    reveal: null, // cards being revealed by "reveal until"
    planeV: PLANE_V,
    nextSeq: 1,
    log: [],
    nextLogId: 1,
  };
}

function newPlayer(game, name) {
  const used = new Set(game.players.map((p) => p.color));
  const p = {
    id: rid(4),
    name,
    token: rid(16),
    color: COLORS.find((c) => !used.has(c)) || COLORS[0],
    life: game.settings.startingLife,
    counters: {},
    cmdDamage: {},
    revealTop: false,
    handRevealed: false,
    deckName: null,
    deck: null,
    bfColor: null,
    out: false,
    autoStack: false,
    stacks: {}, // land/artifact stacks: id -> [card ids], front card first
    zones: {},
  };
  for (const z of PLAYER_ZONES) p.zones[z] = [];
  return p;
}

/** Join (or re-join by name) a game. Returns { player, rejoined }. */
function joinGame(game, rawName) {
  const name = str(String(rawName || '').trim(), 24);
  if (!name) fail('Please enter a name.');
  const existing = game.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (existing) return { player: existing, rejoined: true };
  if (game.players.length >= MAX_PLAYERS) fail('This game is full.');
  const p = newPlayer(game, name);
  game.players.push(p);
  if (!game.turn.active) game.turn.active = p.id;
  addLog(game, `${p.name} joined the game.`);
  return { player: p, rejoined: false };
}

/* ----------------------------------------------------------------- cards */

function cleanTemplate(t) {
  if (!t || typeof t !== 'object') return null;
  const name = str(t.name, 150).trim();
  if (!name) return null;
  const scryfallId = SCRYFALL_ID.test(t.scryfallId || '') ? t.scryfallId.toLowerCase() : null;
  return {
    name,
    qty: int(t.qty, 1, 99, 1),
    scryfallId,
    set: str(t.set, 10) || null,
    cn: str(t.cn, 12) || null,
    img: safeImg(t.img) || (scryfallId ? imageFromId(scryfallId) : null),
    backImg: safeImg(t.backImg),
    backName: str(t.backName, 150) || null,
    typeLine: str(t.typeLine, 150),
    pt: str(t.pt, 12) || null,
    backPt: str(t.backPt, 12) || null,
    loyalty: str(t.loyalty == null ? '' : String(t.loyalty), 6) || null,
    cmc: Number.isFinite(Number(t.cmc)) && t.cmc !== null && t.cmc !== '' ? Number(t.cmc) : null,
    colors: Array.isArray(t.colors) ? t.colors.filter((c) => 'WUBRG'.includes(c)).slice(0, 5) : null,
    backTypeLine: str(t.backTypeLine, 150),
    manaCost: str(t.manaCost, 60),
    oracle: str(t.oracle, 1500),
    backOracle: str(t.backOracle, 1500),
    effects: cleanEffects(t.effects),
    scryfallUri: safeScryfallUrl(t.scryfallUri),
    isCommander: !!t.isCommander,
    clickTap: !!t.clickTap,
    tokens: Array.isArray(t.tokens)
      ? t.tokens
          .slice(0, 12)
          .map((k) => ({ name: str(k && k.name, 80), scryfallId: SCRYFALL_ID.test((k && k.scryfallId) || '') ? k.scryfallId : null }))
          .filter((k) => k.name)
      : [],
  };
}

const WHO = ['self', 'attached', 'yours', 'yoursOther', 'opponents', 'all'];
/** What kind of permanent "who" means (creatures unless the effect says otherwise). */
const OF = ['creature', 'permanent', 'artifact', 'enchantment', 'land', 'planeswalker', 'battle'];
const OF_PLURAL = { creature: 'creatures', permanent: 'permanents', artifact: 'artifacts', enchantment: 'enchantments', land: 'lands', planeswalker: 'planeswalkers', battle: 'battles' };
const COLOR_FILTERS = ['W', 'U', 'B', 'R', 'G', 'C', 'M'];
const COLOR_WORD = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colorless', M: 'multicolored' };

/** Colour / mana value filters on an effect. */
function matchesExtra(card, e) {
  if (e.color) {
    const cols = Array.isArray(card.colors) ? card.colors : null;
    if (!cols) return false;
    if (e.color === 'C' && cols.length) return false;
    if (e.color === 'M' && cols.length < 2) return false;
    if ('WUBRG'.includes(e.color) && !cols.includes(e.color)) return false;
  }
  if (e.mvOp) {
    if (card.cmc == null) return false;
    if (e.mvOp === '<' && !(card.cmc < e.mv)) return false;
    if (e.mvOp === '<=' && !(card.cmc <= e.mv)) return false;
    if (e.mvOp === '=' && card.cmc !== e.mv) return false;
    if (e.mvOp === '>=' && !(card.cmc >= e.mv)) return false;
  }
  return true;
}
function extraText(e) {
  const mv = e.mvOp ? ` with mana value ${e.mvOp === '<=' ? `${e.mv} or less` : e.mvOp === '>=' ? `${e.mv} or greater` : e.mv}` : '';
  return { color: e.color ? `${COLOR_WORD[e.color]} ` : '', mv };
}
const WHERE = ['you', 'opp', 'all', 'yourGraveyard', 'thisCounters'];
const KINDS = ['pt', 'forEach', 'etb', 'keyword', 'type', 'becomeCreature', 'reminder'];
const OPS = ['<=', '=', '>='];
function cleanStatFilters(e, eff, pre) {
  const kw = str(String(e[`${pre}kw`] || '').trim().toLowerCase(), 30);
  if (kw) eff[`${pre}kw`] = kw;
  for (const st of ['p', 't'])
    if (OPS.includes(e[`${pre}${st}Op`]) && e[`${pre}${st}N`] !== '' && e[`${pre}${st}N`] != null && Number.isFinite(Number(e[`${pre}${st}N`]))) {
      eff[`${pre}${st}Op`] = e[`${pre}${st}Op`];
      eff[`${pre}${st}N`] = int(e[`${pre}${st}N`], -99, 99, 0);
    }
}

/** Effects are small structured rules a player builds (or approves) for a card. */
function cleanEffects(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const e of list.slice(0, 12)) {
    if (!e || !KINDS.includes(e.kind)) continue;
    const eff = { kind: e.kind, on: e.on !== false };
    if (e.kind === 'pt' || e.kind === 'etb' || e.kind === 'keyword' || e.kind === 'type' || e.kind === 'forEach') {
      eff.who = WHO.includes(e.who) ? e.who : 'self';
      eff.filter = str(String(e.filter || '').trim(), 30);
      if (OF.includes(e.of) && e.of !== 'creature') eff.of = e.of;
      cleanStatFilters(e, eff, '');
    }
    if (COLOR_FILTERS.includes(e.color)) eff.color = e.color;
    // "only while this has at least N (charge) counters" — Spacecraft stations, level-ups, etc.
    if (e.ctrMin !== '' && e.ctrMin != null && Number.isFinite(Number(e.ctrMin)) && Number(e.ctrMin) > 0) {
      eff.ctrMin = int(e.ctrMin, 1, 99, 1);
      eff.ctrName = str(String(e.ctrName || 'charge').trim(), 20) || 'charge';
    }
    if (e.kind === 'becomeCreature') {
      eff.p = int(e.p, -99, 99, 0);
      eff.t = int(e.t, -99, 99, 0);
    }
    if (e.kind === 'reminder') {
      eff.text = str(String(e.text || '').trim(), 200);
      if (!eff.text) continue;
    }
    if (['<=', '=', '>='].includes(e.mvOp) && e.mv !== '' && e.mv !== null && e.mv !== undefined && Number.isFinite(Number(e.mv))) {
      eff.mvOp = e.mvOp;
      eff.mv = int(e.mv, 0, 20, 0);
    }
    if (e.kind === 'pt' || e.kind === 'forEach') {
      eff.p = int(e.p, -99, 99, 0);
      eff.t = int(e.t, -99, 99, 0);
    }
    if (e.kind === 'forEach') {
      eff.count = str(String(e.count || 'creature').trim(), 30) || 'creature';
      eff.where = WHERE.includes(e.where) ? e.where : 'you';
      if (eff.where === 'thisCounters') eff.count = str(String(e.count || 'any').trim(), 20) || 'any';
      eff.other = !!e.other;
      eff.shares = !!e.shares;
      cleanStatFilters(e, eff, 'c');
    }
    if (e.kind === 'etb') {
      eff.nFrom = e.nFrom === 'power' ? 'power' : '';
      eff.n = int(e.n, 0, 20, 1);
      eff.counter = str(String(e.counter || '+1/+1').trim(), 20) || '+1/+1';
      const ty = str(String(e.typeAdd || '').trim(), 30);
      if (ty) eff.typeAdd = ty;
      if (!eff.n && !eff.nFrom && !eff.typeAdd) continue;
    }
    if (e.kind === 'type') eff.typeAdd = str(String(e.typeAdd || '').trim(), 30);
    if (e.kind === 'type' && !eff.typeAdd) continue;
    if (e.kind === 'keyword') eff.keyword = str(String(e.keyword || '').trim(), 30);
    if (e.kind === 'keyword' && !eff.keyword) continue;
    if (e.note) eff.note = str(e.note, 80);
    out.push(eff);
  }
  return out;
}

const WHO_TEXT = {
  self: 'This creature',
  attached: 'Equipped/enchanted permanent',
  yours: 'Creatures you control',
  yoursOther: 'Other creatures you control',
  opponents: "Creatures your opponents control",
  all: 'All creatures',
};
const WHERE_TEXT = { you: 'you control', opp: 'your opponents control', all: 'on the battlefield', yourGraveyard: 'in your graveyard' };

/** Human-readable sentence for an effect, e.g. "Other Elf creatures you control get +1/+1". */
function describeEffect(e) {
  const base = describeEffectCore(e);
  return e.ctrMin ? `${base} (while this has ${e.ctrMin}+ ${e.ctrName} counter${e.ctrMin === 1 ? '' : 's'})` : base;
}
function describeEffectCore(e) {
  const statText = (pre) => {
    const bits = [];
    if (e[`${pre}kw`]) bits.push(`with ${e[`${pre}kw`]}`);
    const opw = { '<=': 'or less', '>=': 'or greater', '=': '' };
    if (e[`${pre}pOp`]) bits.push(`with power ${e[`${pre}pN`]}${opw[e[`${pre}pOp`]] ? ` ${opw[e[`${pre}pOp`]]}` : ''}`);
    if (e[`${pre}tOp`]) bits.push(`with toughness ${e[`${pre}tN`]}${opw[e[`${pre}tOp`]] ? ` ${opw[e[`${pre}tOp`]]}` : ''}`);
    return bits.length ? ` ${bits.join(' and ')}` : '';
  };
  const who = () => {
    if (e.who === 'self' || e.who === 'attached' || !WHO_TEXT[e.who]) return WHO_TEXT[e.who] || 'This creature';
    const noun = OF_PLURAL[e.of || 'creature'];
    const [pre, rest] = { yours: ['', `${noun} you control`], yoursOther: ['other ', `${noun} you control`], opponents: ['', `${noun} your opponents control`], all: ['all ', noun] }[e.who];
    const x = e.kind === 'forEach' ? { color: '', mv: '' } : extraText(e);
    const out = `${pre}${x.color}${e.filter ? `${e.filter} ` : ''}${rest}${x.mv}${statText('')}`;
    return out[0].toUpperCase() + out.slice(1);
  };
  const plural = !!e.who && e.who !== 'self' && e.who !== 'attached';
  switch (e.kind) {
    case 'pt':
      return `${who()} ${plural ? 'get' : 'gets'} ${sign(e.p)}/${sign(e.t)}`;
    case 'forEach': {
      if (e.where === 'thisCounters')
        return `${who()} ${plural ? 'get' : 'gets'} ${sign(e.p)}/${sign(e.t)} for each ${e.count === 'any' ? '' : `${e.count} `}counter on this card`;
      const rel = e.who === 'self' ? 'it' : 'that creature';
      return `${who()} ${plural ? 'get' : 'gets'} ${sign(e.p)}/${sign(e.t)} for each ${e.other ? 'other ' : ''}${extraText(e).color}${e.count}${extraText(e).mv}${statText('c')} ${WHERE_TEXT[e.where]}${e.shares ? ` that shares a creature type with ${rel}` : ''}`;
    }
    case 'etb': {
      const bits = [];
      if (e.nFrom === 'power') bits.push(`X extra ${e.counter} counters, where X is this card's power`);
      else if (e.n) bits.push(`${e.n} extra ${e.counter} counter${e.n === 1 ? '' : 's'}`);
      const tail = e.typeAdd ? `${bits.length ? ', and' : ''} as ${/^[aeiou]/i.test(e.typeAdd) ? 'an' : 'a'} ${e.typeAdd} in addition to ${plural ? 'their' : 'its'} other types` : '';
      return `${who()} ${plural ? 'enter' : 'enters'}${bits.length ? ` with ${bits.join('')}` : ''}${tail}`;
    }
    case 'becomeCreature':
      return `This becomes an artifact creature with base power/toughness ${e.p}/${e.t}`;
    case 'reminder':
      return `Reminder: ${e.text}`;
    case 'type':
      return `${who()} ${plural ? 'are' : 'is'} ${/^[aeiou]/i.test(e.typeAdd) ? 'an' : 'a'} ${e.typeAdd} in addition to ${plural ? 'their' : 'its'} other types`;
    case 'keyword':
      return `${who()} ${plural ? 'have' : 'has'} ${e.keyword}`;
    default:
      return '';
  }
}

function instantiate(game, tpl, ownerId, extra = {}) {
  const id = rid(5);
  const c = {
    id,
    owner: ownerId,
    name: tpl.name || 'Unknown card',
    scryfallId: tpl.scryfallId || null,
    set: tpl.set || null,
    cn: tpl.cn || null,
    img: tpl.img || null,
    backImg: tpl.backImg || null,
    backName: tpl.backName || null,
    typeLine: tpl.typeLine || '',
    pt: tpl.pt || null,
    backPt: tpl.backPt || null,
    loyalty: tpl.loyalty || null,
    cmc: tpl.cmc == null ? null : tpl.cmc,
    colors: tpl.colors || null,
    backTypeLine: tpl.backTypeLine || '',
    manaCost: tpl.manaCost || '',
    oracle: tpl.oracle || '',
    backOracle: tpl.backOracle || '',
    effects: cleanEffects(tpl.effects),
    ptMod: { p: 0, t: 0 },
    attachedTo: null,
    scryfallUri: tpl.scryfallUri || null,
    tokens: tpl.tokens || [],
    isCommander: !!tpl.isCommander,
    clickTap: !!tpl.clickTap,
    isToken: !!extra.isToken,
    tapped: false,
    flipped: false,
    faceDown: false,
    counters: {},
    note: '',
    x: 0,
    y: 0,
    castCount: 0,
    zone: null,
    zp: null, // id of the player whose zone the card is in (battlefield: controller)
  };
  game.cards[id] = c;
  return c;
}

function zoneArray(game, zone, pid) {
  if (zone === 'stack') return game.stack;
  if (zone === 'reveal') return game.reveal ? game.reveal.ids : null;
  const p = getPlayer(game, pid);
  return p ? p.zones[zone] : null;
}

function detach(game, card) {
  if (!card.zone) return;
  const arr = zoneArray(game, card.zone, card.zp);
  if (arr) {
    const i = arr.indexOf(card.id);
    if (i >= 0) arr.splice(i, 1);
  }
  card.zone = null;
  card.zp = null;
}

function placeIn(game, card, zone, pid, opts = {}) {
  const arr = zoneArray(game, zone, pid);
  if (!arr) fail('Unknown zone.');
  if (zone === 'library') {
    if (opts.pos === 'bottom') arr.push(card.id);
    else if (Number.isInteger(opts.pos)) arr.splice(Math.max(0, Math.min(arr.length, opts.pos)), 0, card.id);
    else arr.unshift(card.id); // index 0 is the top of the library
  } else if (Number.isInteger(opts.pos)) {
    arr.splice(Math.max(0, Math.min(arr.length, opts.pos)), 0, card.id);
  } else {
    arr.push(card.id); // graveyard/exile: last element is the top
  }
  card.zone = zone;
  card.zp = zone === 'stack' ? null : pid;
}

function destroyCard(game, card) {
  if (card.zone === 'battlefield') unstack(game, card);
  detach(game, card);
  delete game.cards[card.id];
}

function removeOwnedCards(game, pid) {
  for (const c of Object.values(game.cards)) if (c.owner === pid) destroyCard(game, c);
}

const currentType = (card) => (card.flipped && card.backTypeLine ? card.backTypeLine : card.typeLine) || '';
let GRANTED = null; // card id -> [types] granted by effects, filled in while computing stats
const extraTypesOf = (card) => (card.extraTypes || []).concat((GRANTED && GRANTED.get(card.id)) || []);
/** Creature types (the words after the dash), plus any gained ones. */
function creatureTypes(card) {
  const tl = currentType(card);
  const sub = tl.includes('—') ? tl.split('—')[1] : '';
  const out = new Set(sub.split(/\s+/).map((w) => w.trim().toLowerCase()).filter(Boolean));
  for (const t of extraTypesOf(card)) out.add(String(t).toLowerCase());
  return out;
}
const isChangeling = (card) => /\bchangeling\b/i.test(card.oracle || '');
/** Do two creatures share at least one creature type (Coat of Arms)? */
function sharesCreatureType(a, b) {
  const ta = creatureTypes(a);
  const tb = creatureTypes(b);
  if ((isChangeling(a) && tb.size) || (isChangeling(b) && ta.size) || (isChangeling(a) && isChangeling(b))) return true;
  for (const t of ta) if (tb.has(t)) return true;
  return false;
}
/** Keywords printed on the card (no effects, so it can be used inside effect maths). */
function printedKeywords(card) {
  const out = new Set();
  const text = card.flipped && card.backOracle ? card.backOracle : card.oracle || '';
  for (const line of text.split('\n')) {
    const parts = line.replace(/\([^)]*\)/g, '').split(',').map((x) => x.trim().toLowerCase().replace(/\.$/, ''));
    if (parts.length && parts.every((p) => KEYWORD_LIST.includes(p) || /^(ward|protection from|equip|enchant)\b/.test(p))) for (const p of parts) out.add(p);
  }
  return out;
}
/** Power/toughness from the card itself, counters and manual bonuses (no effects). */
function plainPT(card) {
  const base = parsePT(card.flipped && card.backPt ? card.backPt : card.pt);
  if (!base || base.p == null || base.t == null) return null;
  const net = (card.counters['+1/+1'] || 0) - (card.counters['-1/-1'] || 0);
  const m = card.ptMod || { p: 0, t: 0 };
  return { p: base.p + net + (m.p || 0), t: base.t + net + (m.t || 0) };
}
const cmpOk = (v, op, n) => (op === '<=' ? v <= n : op === '>=' ? v >= n : op === '=' ? v === n : true);
/** Keyword and power/toughness filters (prefix '' for who gets it, 'c' for what's counted). */
function matchesStatFilters(card, e, pre = '') {
  const kw = e[`${pre}kw`];
  if (kw && !printedKeywords(card).has(kw.toLowerCase())) return false;
  for (const st of ['p', 't']) {
    const op = e[`${pre}${st}Op`];
    if (!op) continue;
    const pt = plainPT(card);
    if (!pt || !cmpOk(pt[st], op, e[`${pre}${st}N`])) return false;
  }
  return true;
}
function isLand(card) {
  return /\bLand\b/.test(currentType(card)) && !/\bCreature\b/.test(currentType(card));
}
function isCreature(card) {
  return /\bCreature\b/.test(currentType(card)) || extraTypesOf(card).some((t) => /^creature$/i.test(t));
}
/** Does a card's type line contain this word (e.g. "Dragon", "artifact")? Handles simple plurals. */
function hasType(card, word) {
  if (!word) return true;
  let w = word.trim().toLowerCase();
  if (w === 'card' || w === 'permanent') return true;
  const tl = `${currentType(card)} ${extraTypesOf(card).join(' ')}`.toLowerCase();
  const re = (x) => new RegExp(`(^|[^a-z])${x.replace(/[^a-z' -]/g, '')}([^a-z]|$)`);
  if (re(w).test(tl)) return true;
  const singular = w.endsWith('ves') ? w.slice(0, -3) + 'f' : w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.endsWith('s') ? w.slice(0, -1) : w;
  return singular !== w && re(singular).test(tl);
}

/** Add counters, letting +1/+1 and -1/-1 cancel each other out like the real rules. */
function addCounter(card, name, delta) {
  if (name === '+1/+1' || name === '-1/-1') {
    const net = (card.counters['+1/+1'] || 0) - (card.counters['-1/-1'] || 0) + (name === '+1/+1' ? delta : -delta);
    delete card.counters['+1/+1'];
    delete card.counters['-1/-1'];
    if (net > 0) card.counters['+1/+1'] = net;
    if (net < 0) card.counters['-1/-1'] = -net;
    return net;
  }
  const v = (card.counters[name] || 0) + delta;
  if (v <= 0) delete card.counters[name];
  else card.counters[name] = v;
  return v;
}

/* ------------------------------------------- zones on the battlefield */

const BF_ZONES = ['library', 'graveyard', 'exile'];
/** Starting layout: library a little right of the middle, exile above it, graveyard below. */
function defaultZonePos() {
  const x = Math.round(TABLE_W / 2 + 260);
  const y = Math.round(TABLE_H / 2 - CARD_H / 2);
  return { library: { x, y }, exile: { x, y: y - CARD_H - 40 }, graveyard: { x, y: y + CARD_H + 40 } };
}
function zonePos(p) {
  const d = defaultZonePos();
  const z = p.zonePos || {};
  const out = {};
  for (const k of BF_ZONES) out[k] = z[k] && Number.isFinite(z[k].x) && Number.isFinite(z[k].y) ? { x: z[k].x, y: z[k].y } : d[k];
  return out;
}

/** Put a card at (or near) the hint point, avoiding other cards. Hint = centre of the placer's screen. */
function autoPlace(game, pid, card, hint) {
  const p = getPlayer(game, pid);
  const others = p.zones.battlefield.map((id) => game.cards[id]).filter((c) => c && c.id !== card.id);
  const zp = zonePos(p);
  const blockers = others.concat(BF_ZONES.map((k) => zp[k])); // don't drop new cards on your library / graveyard / exile
  let cx;
  let cy;
  if (hint && Number.isFinite(Number(hint.x)) && Number.isFinite(Number(hint.y))) {
    cx = Number(hint.x) - CARD_W / 2;
    cy = Number(hint.y) - CARD_H / 2;
  } else if (others.length) {
    cx = others.reduce((s, c) => s + c.x, 0) / others.length;
    cy = others.reduce((s, c) => s + c.y, 0) / others.length;
  } else {
    cx = TABLE_W / 2 - CARD_W / 2;
    cy = TABLE_H / 2 - CARD_H / 2;
  }
  const free = (x, y) => !blockers.some((o) => Math.abs(o.x - x) < 85 && Math.abs(o.y - y) < 115);
  const clampX = (x) => Math.max(0, Math.min(TABLE_W - CARD_W, x));
  const clampY = (y) => Math.max(0, Math.min(TABLE_H - CARD_H, y));
  for (let r = 0; r < 25; r++) {
    // spots in this ring, nearest-row first so cards line up side by side
    const ring = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push([dx, dy]);
    ring.sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]) || Math.abs(a[0]) - Math.abs(b[0]) || b[0] - a[0]);
    for (const [dx, dy] of ring) {
      const x = clampX(cx + dx * 112);
      const y = clampY(cy + dy * 152);
      if (free(x, y)) {
        card.x = x;
        card.y = y;
        return;
      }
    }
  }
  card.x = clampX(cx + 20);
  card.y = clampY(cy + 20);
}

function resetCardState(card) {
  card.tapped = false;
  card.flipped = false;
  card.faceDown = false;
  card.counters = {};
  card.note = '';
  card.ptMod = { p: 0, t: 0 };
  card.attachedTo = null;
  card.extraTypes = [];
}

/* ------------------------------------------------- land / artifact stacks */

const STACK_STEP = 22; // how much of each card behind the front one shows (its name bar)
const stackable = (card) => /\b(Land|Artifact)\b/.test(currentType(card));
function stackOf(game, card) {
  const p = getPlayer(game, card.zp);
  if (!p || !p.stacks) return null;
  for (const [sid, arr] of Object.entries(p.stacks)) if (arr.includes(card.id)) return { p, sid, arr };
  return null;
}
/** Line the stack up above its front card and keep the back cards drawn behind it. */
function layoutStack(game, p, sid, anchor) {
  const arr = (p.stacks[sid] || []).filter((id) => game.cards[id] && game.cards[id].zone === 'battlefield' && game.cards[id].zp === p.id);
  if (arr.length < 2) {
    delete p.stacks[sid];
    return;
  }
  p.stacks[sid] = arr;
  const front = game.cards[arr[0]];
  if (anchor) {
    front.x = anchor.x;
    front.y = anchor.y;
  }
  front.x = Math.max(0, Math.min(TABLE_W - CARD_W, front.x));
  front.y = Math.max((arr.length - 1) * STACK_STEP, Math.min(TABLE_H - CARD_H, front.y));
  arr.forEach((id, k) => {
    const c = game.cards[id];
    c.x = front.x;
    c.y = front.y - k * STACK_STEP;
  });
  const bf = p.zones.battlefield;
  for (const id of arr) bf.splice(bf.indexOf(id), 1);
  for (let k = arr.length - 1; k >= 0; k--) bf.push(arr[k]);
}
/** Take a card out of its stack. A card from the middle splits the stack in two. */
function unstack(game, card) {
  const st = stackOf(game, card);
  if (!st) return;
  const { p, sid, arr } = st;
  const i = arr.indexOf(card.id);
  const front = game.cards[arr[0]];
  const anchor = { x: front.x, y: front.y };
  const before = arr.slice(0, i);
  const after = arr.slice(i + 1);
  delete p.stacks[sid];
  if (i === 0) {
    if (after.length >= 2) {
      p.stacks[sid] = after;
      layoutStack(game, p, sid, anchor);
    } else if (after.length === 1) Object.assign(game.cards[after[0]], anchor);
  } else {
    if (before.length >= 2) {
      p.stacks[sid] = before;
      layoutStack(game, p, sid, anchor);
    }
    if (after.length >= 2) {
      const nid = rid(3);
      p.stacks[nid] = after;
      layoutStack(game, p, nid);
    }
  }
}
/** Put cards into the stack that `target` is in (or start one), at position `index` (0 = front). */
function stackInsert(game, ids, target, index) {
  const p = getPlayer(game, target.zp);
  let st = stackOf(game, target);
  if (!st) {
    const sid = rid(3);
    p.stacks[sid] = [target.id];
    st = { p, sid, arr: p.stacks[sid] };
  }
  const tf = game.cards[st.arr[0]];
  const anchor = { x: tf.x, y: tf.y };
  const arr = st.arr.filter((id) => !ids.includes(id));
  const i = Math.max(0, Math.min(arr.length, index));
  arr.splice(i, 0, ...ids);
  p.stacks[st.sid] = arr;
  layoutStack(game, p, st.sid, anchor);
}
/** Auto-stacking: a land/artifact joins the back of a stack of the same name. */
function autoStack(game, card) {
  const p = getPlayer(game, card.zp);
  if (!p || !p.autoStack || !stackable(card) || card.faceDown || card.attachedTo) return;
  const mate = p.zones.battlefield.map((id) => game.cards[id]).find((c) => c && c.id !== card.id && c.name === card.name && !c.faceDown && !c.attachedTo);
  if (!mate) return;
  const st = stackOf(game, mate);
  stackInsert(game, [card.id], mate, st ? st.arr.length : 1);
}

/* ----------------------------------------------------------- token piles */

const PILE_STATES = ['able', 'tapped', 'sick']; // can tap · tapped · can't tap yet (summoning sick)
const PILE_WORD = { able: 'able to tap', tapped: 'tapped', sick: "can't tap yet" };
const pileTotal = (c) => (c.pile ? c.pile.able + c.pile.tapped + c.pile.sick : 1);
/** A plain token with nothing special on it can join a pile. */
const pileable = (c) =>
  c && c.isToken && c.zone === 'battlefield' && !c.faceDown && !c.attachedTo && !c.note && !c.edited && !Object.keys(c.counters || {}).length && !(c.ptMod && (c.ptMod.p || c.ptMod.t));
const sameToken = (a, b) => a.name === b.name && (a.pt || '') === (b.pt || '') && (a.img || '') === (b.img || '') && (a.typeLine || '') === (b.typeLine || '');
/** A pile down to one token turns back into a normal token; an empty one is gone. */
function settlePile(game, c) {
  if (!c.pile) return;
  const n = pileTotal(c);
  if (n <= 0) {
    leaveCombat(game, c.id);
    destroyCard(game, c);
  } else if (n === 1) {
    c.tapped = c.pile.tapped === 1;
    c.pile = null;
    c.pilePrompt = null;
  }
}
/** Make `n` separate tokens from a pile (placed next to it). */
function splitFromPile(game, c, from, n) {
  const made = [];
  for (let i = 0; i < n && c.pile[from] > 0; i++) {
    c.pile[from] -= 1;
    const t = instantiate(game, c, c.owner, { isToken: true });
    t.isCommander = false;
    t.tapped = from === 'tapped';
    autoPlace(game, c.zp, t, { x: c.x + 170, y: c.y + 70 });
    placeIn(game, t, 'battlefield', c.zp);
    made.push(t);
  }
  return made;
}

/** When a permanent leaves, anything attached to it falls off (stays on the battlefield). */
function dropAttachments(game, card) {
  for (const c of Object.values(game.cards)) if (c.attachedTo === card.id) c.attachedTo = null;
}

/** Effect "who" matching: does source effect e (on card src) apply to target card t? */
function effectHits(game, e, src, t) {
  if (e.who !== 'self' && e.who !== 'attached') {
    const of = e.of || 'creature';
    if (of === 'creature' ? !isCreature(t) : of !== 'permanent' && !hasType(t, of)) return false;
  }
  switch (e.who) {
    case 'self':
      if (t.id !== src.id) return false;
      break;
    case 'attached':
      if (src.attachedTo !== t.id) return false;
      break;
    case 'yours':
      if (t.zp !== src.zp) return false;
      break;
    case 'yoursOther':
      if (t.zp !== src.zp || t.id === src.id) return false;
      break;
    case 'opponents':
      if (t.zp === src.zp) return false;
      break;
    case 'all':
      break;
    default:
      return false;
  }
  if (e.who === 'self' || e.who === 'attached') return true;
  return (!e.filter || hasType(t, e.filter)) && (e.kind === 'forEach' || matchesExtra(t, e)) && matchesStatFilters(t, e, '');
}

function effectSources(game) {
  const out = [];
  for (const p of game.players)
    for (const id of p.zones.battlefield) {
      const c = game.cards[id];
      if (c && !c.faceDown) for (const e of c.effects || []) if (e.on && conditionMet(c, e)) out.push([c, e]);
    }
  return out;
}
/** "While this has at least N charge counters" style conditions. */
function conditionMet(c, e) {
  if (!e.ctrMin) return true;
  return ((c.counters || {})[e.ctrName || 'charge'] || 0) >= e.ctrMin;
}

/** Apply "enters with extra counters" effects to a card that just entered. Returns log notes. */
function applyEtbEffects(game, card) {
  const notes = [];
  if (card.faceDown) return notes;
  const sources = effectSources(game);
  // the entering card is normally already on the battlefield (and so in the list); only add its own if not
  if (!sources.some(([src]) => src.id === card.id))
    for (const e of card.effects || []) if (e.on && e.kind === 'etb' && e.who === 'self' && conditionMet(card, e)) sources.push([card, e]);
  let stats = null;
  for (const [src, e] of sources) {
    if (e.kind !== 'etb') continue;
    if (e.who === 'self' ? src.id !== card.id : !effectHits(game, e, src, card)) continue;
    let n = e.n;
    if (e.nFrom === 'power') {
      stats = stats || computeStats(game);
      const st = stats[src.id];
      const pw = st && st.total ? parseInt(st.total.split('/')[0], 10) : (plainPT(src) || { p: 0 }).p;
      n = Number.isFinite(pw) ? Math.max(0, pw) : 0;
    }
    const from = src.id === card.id ? 'itself' : src.name;
    if (n) {
      addCounter(card, e.counter, n);
      notes.push(`+${n} ${e.counter} from ${from}`);
    }
    if (e.typeAdd) {
      card.extraTypes = card.extraTypes || [];
      if (!card.extraTypes.includes(e.typeAdd)) card.extraTypes.push(e.typeAdd);
      notes.push(`the type ${e.typeAdd} from ${from}`);
    }
  }
  return notes;
}

function countFor(game, e, src, rel = src) {
  let n = 0;
  if (e.where === 'thisCounters') {
    const ctr = src.counters || {};
    if (e.count && e.count !== 'any') return ctr[e.count] || 0;
    return Object.values(ctr).reduce((s2, v) => s2 + (v || 0), 0);
  }
  const ok = (c) => hasType(c, e.count) && matchesExtra(c, e) && matchesStatFilters(c, e, 'c') && (!e.shares || (isCreature(c) && sharesCreatureType(c, rel)));
  if (e.where === 'yourGraveyard') {
    const p = getPlayer(game, src.zp);
    for (const id of p ? p.zones.graveyard : []) if (ok(game.cards[id])) n++;
    return n;
  }
  for (const p of game.players) {
    if (e.where === 'you' && p.id !== src.zp) continue;
    if (e.where === 'opp' && p.id === src.zp) continue;
    for (const id of p.zones.battlefield) {
      const c = game.cards[id];
      if (!c || c.faceDown) continue;
      if (e.other && c.id === rel.id) continue;
      if (ok(c)) n++;
    }
  }
  return n;
}

/**
 * Work out every battlefield card's final power/toughness, with a breakdown
 * of where each bonus came from, plus granted keywords.
 */
function computeStats(game) {
  const stats = {};
  const sources = effectSources(game);
  const prevGranted = GRANTED;
  GRANTED = null;
  const granted = new Map();
  for (const [src, e] of sources) {
    if (e.kind === 'becomeCreature') granted.set(src.id, (granted.get(src.id) || []).concat('Artifact', 'Creature'));
    if (e.kind !== 'type') continue;
    for (const p of game.players)
      for (const id of p.zones.battlefield) {
        const c = game.cards[id];
        if (c && !c.faceDown && effectHits(game, e, src, c)) granted.set(c.id, (granted.get(c.id) || []).concat(e.typeAdd));
      }
  }
  GRANTED = granted;
  try {
    return computeStatsInner(game, stats, sources);
  } finally {
    GRANTED = prevGranted;
  }
}
function computeStatsInner(game, stats, sources) {
  for (const p of game.players)
    for (const id of p.zones.battlefield) {
      const c = game.cards[id];
      if (!c || c.faceDown) continue;
      const becomes = sources.find(([src, e]) => src.id === c.id && e.kind === 'becomeCreature');
      const base = becomes ? parsePT(`${becomes[1].p}/${becomes[1].t}`) : parsePT(c.flipped && c.backPt ? c.backPt : c.pt);
      const reminders = sources.filter(([src, e]) => src.id === c.id && e.kind === 'reminder').map(([, e]) => e.text);
      const parts = [];
      const net = (c.counters['+1/+1'] || 0) - (c.counters['-1/-1'] || 0);
      if (net) parts.push({ src: 'counters', p: net, t: net, counter: true });
      if (c.ptMod && (c.ptMod.p || c.ptMod.t)) parts.push({ src: 'manual bonus', p: c.ptMod.p, t: c.ptMod.t, manual: true });
      const keywords = [];
      for (const [src, e] of sources) {
        if (e.kind === 'pt' && effectHits(game, e, src, c) && (e.p || e.t)) parts.push({ src: src.name, p: e.p, t: e.t });
        if (e.kind === 'forEach' && (e.who === 'self' || !e.who ? src.id === c.id : effectHits(game, e, src, c))) {
          const n = countFor(game, e, src, c);
          if (n) parts.push({ src: `${src.name} (${n} ${e.count}${n === 1 ? '' : 's'})`, p: e.p * n, t: e.t * n });
        }
        if (e.kind === 'keyword' && effectHits(game, e, src, c)) keywords.push({ keyword: e.keyword, src: src.name });
      }
      const gainedTypes = extraTypesOf(c);
      if (!base && !parts.length && !keywords.length && !gainedTypes.length && !reminders.length) continue;
      const sp = parts.reduce((s, x) => s + x.p, 0);
      const st = parts.reduce((s, x) => s + x.t, 0);
      const fx = parts.filter((x) => !x.counter);
      const total = base
        ? {
            p: base.p != null ? String(base.p + sp) : `${base.rawP}${sp ? sign(sp) : ''}`,
            t: base.t != null ? String(base.t + st) : `${base.rawT}${st ? sign(st) : ''}`,
          }
        : null;
      stats[id] = {
        base: base ? `${base.rawP}/${base.rawT}` : null,
        total: total ? `${total.p}/${total.t}` : null,
        parts,
        keywords,
        // sum of non-counter bonuses (manual + effects), shown as one badge on the card
        fx: fx.length ? { p: fx.reduce((s, x) => s + x.p, 0), t: fx.reduce((s, x) => s + x.t, 0) } : null,
        types: gainedTypes,
        creature: isCreature(c),
        reminders,
      };
    }
  return stats;
}

/** Display name used in the log, hiding hidden information. */
function logName(card, fromZone, toZone) {
  if (card.faceDown) return 'a face-down card';
  if (PUBLIC_ZONES.has(fromZone) || PUBLIC_ZONES.has(toZone)) return card.name;
  return 'a card';
}

function zoneLabel(game, actor, zone, pid, pos) {
  if (zone === 'stack') return 'the stack';
  const owner = pid === actor.id ? 'their' : `${(getPlayer(game, pid) || {}).name || '?'}'s`;
  if (zone === 'library') return `${pos === 'bottom' ? 'the bottom of ' : 'the top of '}${owner} library`;
  return `${owner} ${zone}`;
}

function moveCard(game, actor, a, { quiet = false } = {}) {
  const card = needCard(game, a.cardId);
  const to = a.to;
  if (to !== 'stack' && !PLAYER_ZONES.includes(to)) fail('Unknown destination zone.');
  const fromZone = card.zone;
  const fromP = card.zp;

  let destP = null;
  if (to === 'battlefield') {
    destP = a.playerId && getPlayer(game, a.playerId) ? a.playerId : fromZone === 'battlefield' ? fromP : getPlayer(game, card.owner) ? card.owner : actor.id;
  } else if (to !== 'stack') {
    // Cards always go to their OWNER's hand / library / graveyard / exile / command zone.
    destP = card.owner;
  }

  // Tokens stop existing once they leave the battlefield / stack.
  if (card.isToken && to !== 'battlefield' && to !== 'stack') {
    if (!quiet) addLog(game, `${actor.name}: token ${card.name} left the battlefield and was removed.`);
    dropAttachments(game, card);
    destroyCard(game, card);
    return;
  }

  if (fromZone === 'command' && card.isCommander && (to === 'battlefield' || to === 'stack')) card.castCount += 1;

  const sameBattlefield = fromZone === 'battlefield' && to === 'battlefield';
  if (fromZone === 'battlefield' && (to !== 'battlefield' || fromP !== destP)) unstack(game, card);
  if (fromZone === 'hand' && to === 'hand' && fromP === destP) quiet = true; // just re-sorting a hand
  detach(game, card);
  if (fromZone === 'battlefield' && to !== 'battlefield') dropAttachments(game, card);

  if (!sameBattlefield) {
    const keepFaceDown = fromZone === 'battlefield' && to === 'battlefield';
    if (fromZone === 'battlefield' || fromZone === 'stack' || to !== 'battlefield') resetCardState(card);
    card.faceDown = keepFaceDown ? card.faceDown : (to === 'battlefield' || to === 'exile') && !!a.faceDown;
  }
  if (to === 'battlefield') {
    if (Number.isFinite(Number(a.x)) && Number.isFinite(Number(a.y))) {
      card.x = num(a.x, 0, TABLE_W - CARD_W, 0);
      card.y = num(a.y, 0, TABLE_H - CARD_H, 0);
    } else if (!sameBattlefield) {
      autoPlace(game, destP, card, a.hint);
    }
  }
  placeIn(game, card, to, destP, { pos: a.pos });
  if (fromZone !== to) card.hl = [];
  if (fromZone === 'reveal' && game.reveal) {
    if (game.reveal.found === card.id) game.reveal.found = null;
    if (!game.reveal.ids.length) game.reveal = null;
  }
  if (fromZone === 'battlefield' && (to !== 'battlefield' || fromP !== destP)) leaveCombat(game, card.id);
  if (to === 'battlefield' && fromZone !== 'battlefield' && !card.faceDown && /\bPlaneswalker\b/.test(currentType(card)) && card.loyalty && /^\d+$/.test(card.loyalty) && !card.counters.loyalty)
    card.counters.loyalty = Number(card.loyalty);
  const etb = to === 'battlefield' && fromZone !== 'battlefield' ? applyEtbEffects(game, card) : [];
  if (to === 'battlefield' && fromZone !== 'battlefield') autoStack(game, card);

  if (!quiet) {
    const nm = logName(card, fromZone, to);
    const from = fromZone ? zoneLabel(game, actor, fromZone, fromP) : 'nowhere';
    const dest = zoneLabel(game, actor, to, destP, a.pos);
    let text;
    if (fromZone === 'hand' && to === 'battlefield' && destP === actor.id) text = `${actor.name} played ${nm}.`;
    else if (fromZone === 'hand' && to === 'stack') text = `${actor.name} cast ${nm}.`;
    else if (fromZone === 'command' && (to === 'stack' || to === 'battlefield'))
      text = `${actor.name} cast ${nm} from the command zone (cast ${card.castCount} time${card.castCount === 1 ? '' : 's'}).`;
    else text = `${actor.name} moved ${nm} from ${from} to ${dest}.`;
    if (etb.length) text += ` It entered with ${etb.join(', ')}.`;
    addLog(game, text);
  }
}

function buildDeck(game, player) {
  removeOwnedCards(game, player.id);
  if (!player.deck) return;
  for (const tpl of player.deck.cards) {
    for (let i = 0; i < tpl.qty; i++) {
      const c = instantiate(game, tpl, player.id);
      placeIn(game, c, tpl.isCommander ? 'command' : 'library', player.id, { pos: 'bottom' });
    }
  }
  shuffleLibrary(player);
}

function drawCards(game, player, n) {
  let drawn = 0;
  for (let i = 0; i < n; i++) {
    const id = player.zones.library[0];
    if (!id) break;
    const c = game.cards[id];
    detach(game, c);
    placeIn(game, c, 'hand', player.id);
    drawn++;
  }
  return drawn;
}

function resetPlayerState(game, p) {
  p.life = game.settings.startingLife;
  p.counters = {};
  p.cmdDamage = {};
  p.revealTop = false;
  p.handRevealed = false;
  p.zonePos = defaultZonePos(); // a new game puts the zones back in their starting spots
}

/* ---------------------------------------------------------------- actions */

/** Turn order: from the opening roll, plus anyone who joined later. */
function turnOrder(game) {
  const order = (game.order || []).filter((id) => getPlayer(game, id));
  for (const p of game.players) if (!order.includes(p.id)) order.push(p.id);
  return order;
}

function resolveTurnOrder(game) {
  const st = game.setup;
  const res = st.results;
  const cmp = (a, b) => {
    const ra = res[a] || [];
    const rb = res[b] || [];
    for (let i = 0; i < Math.max(ra.length, rb.length); i++) {
      const x = ra[i] || 0;
      const y = rb[i] || 0;
      if (x !== y) return y - x;
    }
    return 0;
  };
  const sorted = st.rollers.slice().sort(cmp);
  const tied = new Set();
  for (let i = 0; i < sorted.length - 1; i++)
    if (cmp(sorted[i], sorted[i + 1]) === 0) {
      tied.add(sorted[i]);
      tied.add(sorted[i + 1]);
    }
  if (tied.size) {
    st.eligible = [...tied];
    st.round += 1;
    addLog(game, `Tie between ${[...tied].map((id) => getPlayer(game, id).name).join(' and ')}! Roll again.`, { kind: 'turn' });
    return;
  }
  game.order = sorted.concat(game.players.map((p) => p.id).filter((id) => !sorted.includes(id)));
  game.turn = { active: sorted[0], number: 1, phase: 1 };
  st.stage = 'done';
  game.turn.round = 1;
  game.turn.seat = 1;
  game.turn.startedAt = Date.now();
  addLog(game, `Turn order: ${game.order.map((id) => getPlayer(game, id).name).join(' → ')}. ${getPlayer(game, sorted[0]).name} goes first!`, {
    kind: 'turn',
  });
  addLog(game, `— Turn 1.1: ${getPlayer(game, sorted[0]).name}'s turn —`, { kind: 'turn', head: true });
  // (table rule: the first player draws on their first turn too, whatever the player count)
  const first = getPlayer(game, sorted[0]);
  if (game.settings.autoDraw && first && drawCards(game, first, 1)) {
    addLog(game, `${first.name} drew for the turn.`);
    game.turn.phase = 3;
  }
}

/* ------------------------------------------------------------ keywords */

const KEYWORD_LIST = ['flying', 'first strike', 'double strike', 'deathtouch', 'haste', 'hexproof', 'indestructible', 'lifelink', 'menace', 'reach', 'trample', 'vigilance', 'defender', 'flash', 'infect', 'shroud', 'prowess', 'wither'];

/** Keywords printed on the card (lines like "Flying, vigilance") plus ones granted by effects. */
function cardKeywords(game, card, stats) {
  const out = printedKeywords(card);
  const st = (stats || computeStats(game))[card.id];
  if (st) for (const k of st.keywords) out.add(String(k.keyword).toLowerCase());
  return out;
}

/* -------------------------------------------------------------- combat */

function combatParticipants(game) {
  const cb = game.combat;
  if (!cb) return [];
  const ids = new Set([cb.attacker]);
  for (const at of cb.attacks) {
    if (at.target.kind === 'player') ids.add(at.target.id);
    else {
      const pw = game.cards[at.target.id];
      if (pw && pw.zp) ids.add(pw.zp);
    }
  }
  return [...ids].filter((id) => getPlayer(game, id));
}

/** Who defends this attack: the attacked player, or the planeswalker's controller. */
function defenderOf(game, at) {
  if (at.target.kind === 'player') return at.target.id;
  const pw = game.cards[at.target.id];
  return pw ? pw.zp : null;
}

function leaveCombat(game, cardId) {
  const cb = game.combat;
  if (!cb) return;
  cb.attacks = cb.attacks.filter((at) => at.cardId !== cardId && !(at.target.kind === 'pw' && at.target.id === cardId));
  for (const at of cb.attacks) at.blockers = at.blockers.filter((b) => b !== cardId);
}

function combatChanged(game) {
  if (game.combat) game.combat.done = {};
}

/** "If it connects" damage: power (with bonuses), doubled for double strike, then the column's +X / ×N in order. */
function attackDamage(game, at, stats) {
  const c = game.cards[at.cardId];
  if (!c) return null;
  const st = stats[c.id];
  let p = null;
  if (st && st.total) {
    const v = st.total.split('/')[0];
    p = /^-?\d+$/.test(v) ? Number(v) : null;
  } else {
    const b = parsePT(c.flipped && c.backPt ? c.backPt : c.pt);
    p = b ? b.p : null;
  }
  if (p == null) return null;
  let dmg = Math.max(0, p) * (c.pile ? at.count || 1 : 1);
  if (cardKeywords(game, c, stats).has('double strike')) dmg *= 2;
  for (const m of at.mods) dmg = m.op === 'x' ? dmg * m.n : dmg + m.n;
  return Math.max(0, dmg);
}

function endCombat(game, actor) {
  const cb = game.combat;
  const stats = computeStats(game);
  const tapped = [];
  for (const at of cb.attacks) {
    const c = game.cards[at.cardId];
    if (!c || c.zone !== 'battlefield') continue;
    if (!cardKeywords(game, c, stats).has('vigilance')) {
      if (c.pile) {
        const n = Math.min(at.count || 1, c.pile.able);
        c.pile.able -= n;
        c.pile.tapped += n;
        tapped.push(`${n} ${c.name}`);
        continue;
      }
      c.tapped = true;
      tapped.push(c.name);
    }
  }
  const lines = cb.attacks.map((at) => {
    const c = game.cards[at.cardId];
    const tgt = at.target.kind === 'player' ? (getPlayer(game, at.target.id) || {}).name : (game.cards[at.target.id] || {}).name;
    const blk = at.blockers.map((b) => (game.cards[b] || {}).name).filter(Boolean);
    const d = attackDamage(game, at, stats);
    return `${c ? `${c.pile ? `${at.count || 1}× ` : ''}${c.name}` : '?'} → ${tgt || '?'}${blk.length ? ` (blocked by ${blk.join(', ')})` : ' (unblocked)'}${d == null ? '' : `, ${d} dmg`}`;
  });
  addLog(game, `Combat done. ${lines.join('; ') || 'No attackers.'}`, { kind: 'turn' });
  game.combat = null;
  if (game.turn.phase === 4) game.turn.phase = 5;
}

/* ------------------------------------------------------------ permission */

const UNDO_BARRIERS = new Set(['shuffle', 'mulligan', 'startGame', 'rollInitiative', 'rollDie', 'roll', 'coin', 'revealUntil', 'revealX', 'resolveReveal']);

/** Returns the id of the player who must approve this action, or null. */
function needsPermission(game, actor, a) {
  const other = (pid) => (pid && pid !== actor.id && getPlayer(game, pid) ? pid : null);
  const cardVictim = (id) => {
    const c = game.cards[id];
    if (!c) return null;
    return ['battlefield', 'hand', 'library'].includes(c.zone) ? other(c.zp) : null;
  };
  switch (a.type) {
    case 'tap':
      if (Array.isArray(a.cardIds)) {
        for (const id of a.cardIds) {
          const v = cardVictim(id);
          if (v) return v;
        }
        return null;
      }
      return cardVictim(a.cardId);
    case 'move':
    case 'position':
    case 'cardCounter':
    case 'flip':
    case 'faceDown':
    case 'note':
    case 'setPtMod':
    case 'setEffects':
    case 'unattach':
    case 'editCard':
    case 'makePile':
    case 'pileMove':
    case 'pileSplit':
    case 'setCastCount':
    case 'setTokenImage':
    case 'stackInsert':
    case 'stackReorder':
    case 'stackBreak':
      return cardVictim(a.cardId);
    case 'attach':
      return cardVictim(a.cardId) || cardVictim(a.targetId);
    case 'untapAll':
    case 'life':
    case 'setLife':
    case 'playerCounter':
    case 'cmdDamage':
    case 'createToken':
      return other(a.playerId);
    case 'viewZone':
      return a.zone === 'library' ? other(a.playerId) : null;
    default:
      return null;
  }
}

/** Plain-English description of an action, written for the person being asked. */
function describeRequest(game, actor, a) {
  const c = a.cardId ? game.cards[a.cardId] : null;
  const nm = c ? (c.faceDown ? 'a face-down card' : c.zone === 'hand' || c.zone === 'library' ? `a card in your ${c.zone}` : c.name) : 'a card';
  const n = Math.abs(Number(a.delta) || 0);
  switch (a.type) {
    case 'move': {
      let where;
      if (a.to === 'battlefield') where = a.playerId === actor.id ? 'their battlefield (take control of it)' : 'the battlefield';
      else if (a.to === 'library') where = `the ${a.pos === 'bottom' ? 'bottom' : 'top'} of its owner's library`;
      else if (a.to === 'stack') where = 'the stack';
      else where = `its owner's ${a.to}`;
      return `move ${nm} to ${where}`;
    }
    case 'position':
      return `rearrange ${nm} on your battlefield`;
    case 'tap':
      if (Array.isArray(a.cardIds)) return `tap/untap ${a.cardIds.length} of your permanents`;
      return `${c && c.tapped ? 'untap' : 'tap'} ${nm}`;
    case 'cardCounter':
      return `${a.delta > 0 ? 'put' : 'remove'} ${n} ${a.name} counter${n === 1 ? '' : 's'} ${a.delta > 0 ? 'on' : 'from'} ${nm}`;
    case 'flip':
      return `transform ${nm}`;
    case 'faceDown':
      return `turn ${nm} face ${c && c.faceDown ? 'up' : 'down'}`;
    case 'note':
      return `put a note on ${nm}: "${str(String(a.text || ''), 80)}"`;
    case 'setPtMod':
      return `give ${nm} a ${sign(int(a.p, -99, 99, 0))}/${sign(int(a.t, -99, 99, 0))} bonus`;
    case 'setEffects':
      return `change the effects on ${nm}`;
    case 'attach': {
      const t = game.cards[a.targetId];
      return `attach ${c ? c.name : 'a card'} to ${t ? t.name : 'a card'}`;
    }
    case 'unattach':
      return `unattach ${nm}`;
    case 'untapAll':
      return 'untap all your permanents';
    case 'life':
      return `make you ${a.delta > 0 ? 'gain' : 'lose'} ${n} life`;
    case 'setLife':
      return `set your life to ${int(a.value, -9999, 9999, 0)}`;
    case 'playerCounter':
      return `${a.delta > 0 ? 'give you' : 'remove'} ${n} ${a.name} counter${n === 1 ? '' : 's'}`;
    case 'cmdDamage': {
      const src = game.cards[a.sourceId];
      return `${a.delta > 0 ? 'deal you' : 'remove'} ${n} commander damage${src ? ` from ${src.name}` : ''}`;
    }
    case 'createToken':
      return `create ${int(a.count, 1, 30, 1)} ${str(a.name, 60) || 'token'} token(s) on your battlefield`;
    case 'viewZone':
      return a.count ? `look at the top ${int(a.count, 1, 99, 1)} cards of your library` : 'search your library';
    case 'undo':
      return 'undo your last action';
    default:
      return a.type;
  }
}

function createRequest(game, actor, victimId, action) {
  if (game.requests.filter((r) => r.from === actor.id).length >= 5) fail('You already have several requests waiting. Wait for answers (or cancel some).');
  const victim = needPlayer(game, victimId);
  const req = {
    id: rid(4),
    from: actor.id,
    to: victim.id,
    action: JSON.parse(JSON.stringify(action)),
    text: describeRequest(game, actor, action),
    t: Date.now(),
  };
  game.requests.push(req);
  addLog(game, `${actor.name} asked ${victim.name} for permission to ${req.text}.`, { kind: 'warn' });
  return { pendingRequest: req.id, waitingFor: victim.name };
}

const LOGGED_WHEN_OUT = new Set(['setOut', 'chat', 'react', 'respond', 'startGame', 'removePlayer', 'loadDeck']);
/** Players who are out can play with their own cards; none of it shows in the log. */
function applyAction(game, actor, a, opts = {}) {
  const firstId = game.nextLogId;
  const res = applyActionInner(game, actor, a, opts);
  if (actor && actor.out && a && !LOGGED_WHEN_OUT.has(a.type)) game.log = game.log.filter((e) => e.id < firstId);
  return res;
}
const SPLITS_PILE = new Set(['cardCounter', 'setCounters', 'setPtMod', 'note', 'attach', 'editCard', 'setTokenImage', 'faceDown', 'flip']);
function applyActionInner(game, actor, a, opts = {}) {
  if (!a || typeof a !== 'object') fail('Bad action.');
  if (SPLITS_PILE.has(a.type) && a.cardId && game.cards[a.cardId] && game.cards[a.cardId].pile) {
    // changing one token in a pile makes it its own token
    const c = game.cards[a.cardId];
    const from = PILE_STATES.find((k) => c.pile[k] > 0);
    const [one] = splitFromPile(game, c, from, 1);
    settlePile(game, c);
    a = { ...a, cardId: one.id };
  }
  if (!opts.approved) {
    const victim = needsPermission(game, actor, a);
    if (victim) return createRequest(game, actor, victim, a);
  }
  const t = a.type;
  let result = {};

  switch (t) {
    case 'move':
      moveCard(game, actor, a);
      break;

    case 'position': {
      const c = needCard(game, a.cardId);
      if (c.zone !== 'battlefield') fail('Card is not on the battlefield.');
      const st = stackOf(game, c);
      if (st) {
        if (st.arr[0] === c.id) layoutStack(game, st.p, st.sid, { x: num(a.x, 0, TABLE_W - CARD_W, c.x), y: num(a.y, 0, TABLE_H - CARD_H, c.y) });
        return { silentVersion: true };
      }
      c.x = num(a.x, 0, TABLE_W - CARD_W, c.x);
      c.y = num(a.y, 0, TABLE_H - CARD_H, c.y);
      // bring to front
      const arr = getPlayer(game, c.zp).zones.battlefield;
      arr.splice(arr.indexOf(c.id), 1);
      arr.push(c.id);
      return { silentVersion: true };
    }

    case 'tap': {
      const ids = Array.isArray(a.cardIds) ? a.cardIds.slice(0, 100) : [a.cardId];
      const names = [];
      let state = null;
      for (const id of ids) {
        const c = game.cards[id];
        if (!c || c.zone !== 'battlefield') continue;
        if (c.pile) {
          const tapOne = typeof a.tapped === 'boolean' ? a.tapped : c.pile.able > 0;
          const from = tapOne ? 'able' : 'tapped';
          const n = Math.min(int(a.n, 1, 999, 1), c.pile[from]);
          if (!n) continue;
          c.pile[from] -= n;
          c.pile[tapOne ? 'tapped' : 'able'] += n;
          state = tapOne;
          names.push(`${n} ${c.name}`);
          continue;
        }
        c.tapped = typeof a.tapped === 'boolean' ? a.tapped : !c.tapped;
        state = c.tapped;
        names.push(c.faceDown && c.zp !== actor.id ? 'a face-down card' : c.name);
      }
      if (names.length)
        addLog(game, `${actor.name} ${state ? 'tapped' : 'untapped'} ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''}.`);
      break;
    }

    case 'untapAll': {
      const p = a.playerId ? needPlayer(game, a.playerId) : actor;
      for (const id of p.zones.battlefield) {
        const c = game.cards[id];
        c.tapped = false;
        if (c.pile) {
          c.pile.able += c.pile.tapped;
          c.pile.tapped = 0;
        }
      }
      addLog(game, `${actor.name} untapped all of ${p.id === actor.id ? 'their' : `${p.name}'s`} permanents.`);
      break;
    }

    case 'draw': {
      const n = int(a.n, 1, 50, 1);
      const got = drawCards(game, actor, n);
      if (got < n) addLog(game, `${actor.name} tried to draw ${n} but their library only had ${got}.`, { kind: 'warn' });
      else addLog(game, `${actor.name} drew ${n === 1 ? 'a card' : `${n} cards`}.`);
      break;
    }

    case 'mill': {
      const n = int(a.n, 1, 100, 1);
      const names = [];
      for (let i = 0; i < n && actor.zones.library.length; i++) {
        const c = game.cards[actor.zones.library[0]];
        detach(game, c);
        placeIn(game, c, 'graveyard', actor.id);
        names.push(c.name);
      }
      addLog(game, `${actor.name} milled ${names.length}: ${names.join(', ') || 'nothing'}.`);
      break;
    }

    case 'exileTop': {
      const n = int(a.n, 1, 100, 1);
      const names = [];
      for (let i = 0; i < n && actor.zones.library.length; i++) {
        const c = game.cards[actor.zones.library[0]];
        detach(game, c);
        c.faceDown = !!a.faceDown;
        placeIn(game, c, 'exile', actor.id);
        names.push(c.faceDown ? 'a face-down card' : c.name);
      }
      addLog(game, `${actor.name} exiled the top ${names.length} of their library: ${names.join(', ')}.`);
      break;
    }

    case 'shuffle':
      shuffleLibrary(actor);
      addLog(game, `${actor.name} shuffled their library.`);
      break;

    case 'mulligan': {
      const st = game.setup;
      if (st && st.stage === 'mulligan' && st.kept[actor.id]) fail('You already kept your hand.');
      for (const id of actor.zones.hand.slice()) {
        const c = game.cards[id];
        detach(game, c);
        placeIn(game, c, 'library', actor.id);
      }
      shuffleLibrary(actor);
      drawCards(game, actor, 7);
      if (st && st.stage === 'mulligan') {
        st.mulls[actor.id] = (st.mulls[actor.id] || 0) + 1;
        addLog(game, `${actor.name} mulliganed (mulligan #${st.mulls[actor.id]}).`);
      } else addLog(game, `${actor.name} shuffled their hand away and drew a new 7.`);
      break;
    }

    case 'keep': {
      const st = game.setup;
      if (!st || st.stage !== 'mulligan') fail('There is nothing to keep right now.');
      if (!st.rollers.includes(actor.id)) fail("You don't have a deck in this game.");
      st.kept[actor.id] = true;
      const m = st.mulls[actor.id] || 0;
      addLog(game, `${actor.name} kept their hand${m ? ` after ${m} mulligan${m === 1 ? '' : 's'}` : ''}.`);
      if (st.rollers.every((id) => st.kept[id])) {
        st.stage = 'roll';
        st.eligible = st.rollers.slice();
        addLog(game, 'Everyone has kept. Flick your d20 to roll for turn order!', { kind: 'turn' });
      }
      break;
    }

    case 'rollInitiative': {
      const st = game.setup;
      if (!st || st.stage !== 'roll') fail('Not rolling for turn order right now.');
      if (!st.eligible.includes(actor.id)) fail('You have already rolled. Waiting for the others.');
      const v = randomInt(20) + 1;
      (st.results[actor.id] = st.results[actor.id] || []).push(v);
      st.eligible = st.eligible.filter((x) => x !== actor.id);
      const idx = st.rollers.indexOf(actor.id);
      st.anims[actor.id] = {
        seq: game.nextSeq++,
        value: v,
        sx: 60 + idx * ((TRAY_W - 200) / Math.max(1, st.rollers.length - 1 || 1)),
        sy: TRAY_H - 110,
        vx: num(a.vx, -6000, 6000, 600),
        vy: num(a.vy, -6000, 6000, -800),
      };
      const fr = simulateDie(st.anims[actor.id].sx, st.anims[actor.id].sy, st.anims[actor.id].vx, st.anims[actor.id].vy, TRAY_W, TRAY_H);
      addLog(game, `${actor.name} rolled ${v} for turn order.`, { kind: 'roll', showAt: Date.now() + Math.round((fr.length / 60) * 1000) + 250 });
      if (!st.eligible.length) resolveTurnOrder(game);
      break;
    }

    case 'closeSetup':
      if (game.setup && game.setup.stage === 'done') game.setup = null;
      break;

    case 'placeDie': {
      const mine = Object.values(game.dice).filter((d) => d.owner === actor.id);
      if (mine.length >= 3) fail('You already have 3 dice out. Tap one to remove it.');
      const id = rid(3);
      const hx = a.hint && Number.isFinite(Number(a.hint.x)) ? Number(a.hint.x) : TABLE_W / 2;
      const hy = a.hint && Number.isFinite(Number(a.hint.y)) ? Number(a.hint.y) : TABLE_H / 2;
      game.dice[id] = { id, owner: actor.id, x: num(hx - 35 + mine.length * 90, 0, TABLE_W - 70, 0), y: num(hy - 35, 0, TABLE_H - 70, 0), value: null, seq: 0 };
      break;
    }

    case 'rollDie': {
      const d = game.dice[a.dieId] || fail('That die is gone.');
      if (d.owner !== actor.id) fail("That's not your die.");
      if (Number.isFinite(Number(a.x)) && Number.isFinite(Number(a.y))) {
        d.x = num(a.x, 0, TABLE_W - 70, d.x);
        d.y = num(a.y, 0, TABLE_H - 70, d.y);
      }
      const reg = dieRegion(d.x, d.y);
      Object.assign(d, { rx: reg.x0, ry: reg.y0, rw: reg.w, rh: reg.h });
      const frames = simulateDie(d.x, d.y, num(a.vx, -6000, 6000, 600), num(a.vy, -6000, 6000, -600), reg.w, reg.h, 70, reg.x0, reg.y0);
      d.sx = d.x;
      d.sy = d.y;
      d.vx = num(a.vx, -6000, 6000, 600);
      d.vy = num(a.vy, -6000, 6000, -600);
      [d.x, d.y] = frames[frames.length - 1];
      d.value = randomInt(20) + 1;
      d.seq = game.nextSeq++;
      d.kind = 'd20';
      addLog(game, `${actor.name} rolled a d20: ${d.value}`, { kind: 'roll', showAt: Date.now() + Math.round((frames.length / 60) * 1000) + 250 });
      break;
    }

    case 'removeDie': {
      const d = game.dice[a.dieId];
      if (d && d.owner === actor.id) delete game.dice[a.dieId];
      break;
    }

    case 'setColor': {
      const c = String(a.color || '');
      actor.bfColor = /^#[0-9a-f]{6}$/i.test(c) ? c : null;
      break;
    }

    case 'setPtMod': {
      const c = needCard(game, a.cardId);
      c.ptMod = { p: int(a.p, -99, 99, 0), t: int(a.t, -99, 99, 0) };
      addLog(game, c.ptMod.p || c.ptMod.t ? `${actor.name} gave ${c.name} a ${sign(c.ptMod.p)}/${sign(c.ptMod.t)} bonus.` : `${actor.name} cleared the bonus on ${c.name}.`);
      break;
    }

    case 'setEffects': {
      const c = needCard(game, a.cardId);
      const effects = cleanEffects(a.effects);
      // every copy of this card owned by the same player, plus their saved deck list
      for (const x of Object.values(game.cards)) if (x.owner === c.owner && x.name === c.name && !x.isToken) x.effects = JSON.parse(JSON.stringify(effects));
      if (c.isToken) c.effects = effects;
      const owner = getPlayer(game, c.owner);
      if (owner && owner.deck) for (const tpl of owner.deck.cards) if (tpl.name === c.name) tpl.effects = JSON.parse(JSON.stringify(effects));
      addLog(game, `${actor.name} updated the effects on ${c.name}${effects.length ? `: ${effects.map(describeEffect).join('; ')}` : ' (none)'}.`);
      result.effectsSaved = { owner: c.owner, name: c.name, effects };
      break;
    }

    case 'attach': {
      const c = needCard(game, a.cardId);
      const target = needCard(game, a.targetId);
      if (c.zone !== 'battlefield' || target.zone !== 'battlefield') fail('Both cards need to be on the battlefield.');
      if (c.id === target.id || target.attachedTo === c.id) fail("Can't attach that there.");
      c.attachedTo = target.id;
      for (const x of Object.values(game.cards)) if (x.attachedTo === c.id) x.attachedTo = null;
      addLog(game, `${actor.name} attached ${c.name} to ${target.faceDown ? 'a face-down card' : target.name}.`);
      break;
    }

    case 'unattach': {
      const c = needCard(game, a.cardId);
      if (!c.attachedTo) break;
      const t = game.cards[c.attachedTo];
      c.attachedTo = null;
      if (t && t.zp === c.zp) {
        autoPlace(game, c.zp, c, { x: t.x + 170, y: t.y + 70 });
      } else autoPlace(game, c.zp, c, a.hint);
      addLog(game, `${actor.name} unattached ${c.name}.`);
      break;
    }

    case 'proliferate': {
      const times = int(a.n, 1, 20, 1);
      const names = [];
      for (const id of (Array.isArray(a.cardIds) ? a.cardIds : []).slice(0, 200)) {
        const c = game.cards[id];
        if (!c || c.zone !== 'battlefield') continue;
        const kinds = Object.keys(c.counters);
        if (!kinds.length) continue;
        for (const k of kinds) addCounter(c, k, times);
        names.push(c.faceDown ? 'a face-down card' : c.name);
      }
      for (const pid of (Array.isArray(a.playerIds) ? a.playerIds : []).slice(0, 8)) {
        const p = getPlayer(game, pid);
        if (!p || !Object.keys(p.counters).length) continue;
        for (const k of Object.keys(p.counters)) p.counters[k] += times;
        names.push(p.name);
      }
      const tx = times > 1 ? ` ${times} times` : '';
      addLog(game, names.length ? `${actor.name} proliferated${tx}: ${names.join(', ')}.` : `${actor.name} proliferated${tx} (nothing had counters).`);
      break;
    }

    case 'moveZone': {
      if (!BF_ZONES.includes(a.zone)) fail('Unknown zone.');
      const pos = zonePos(actor);
      pos[a.zone] = { x: num(a.x, 0, TABLE_W - CARD_W, pos[a.zone].x), y: num(a.y, 0, TABLE_H - CARD_H, pos[a.zone].y) };
      actor.zonePos = pos;
      return { quiet: true };
    }

    case 'reorderHand': {
      const c = needCard(game, a.cardId);
      if (c.zone !== 'hand' || c.zp !== actor.id) fail('That card is not in your hand.');
      detach(game, c);
      placeIn(game, c, 'hand', actor.id, { pos: int(a.index, 0, 200, 0) });
      return { quiet: true };
    }

    case 'react': {
      const entry = game.log.find((e) => e.id === Number(a.logId));
      if (!entry) fail('That message is too old to react to.');
      if (!REACTIONS.includes(a.emoji)) fail('Unknown reaction.');
      entry.reactions = entry.reactions || {};
      const list = entry.reactions[a.emoji] || [];
      const i = list.indexOf(actor.id);
      if (i >= 0) list.splice(i, 1);
      else list.push(actor.id);
      if (list.length) entry.reactions[a.emoji] = list;
      else delete entry.reactions[a.emoji];
      return { quiet: true };
    }

    case 'setCounters': {
      const c = needCard(game, a.cardId);
      const want = {};
      for (const [k, v] of Object.entries(a.counters || {}).slice(0, 30)) {
        const name = str(String(k).trim(), 20);
        const n = int(v, -999, 999, 0);
        if (name && n) want[name] = (want[name] || 0) + n;
      }
      // +1/+1 and -1/-1 cancel out
      const net = (want['+1/+1'] || 0) - (want['-1/-1'] || 0);
      delete want['+1/+1'];
      delete want['-1/-1'];
      if (net > 0) want['+1/+1'] = net;
      if (net < 0) want['-1/-1'] = -net;
      for (const k of Object.keys(want)) if (want[k] <= 0) delete want[k];
      const before = c.counters;
      c.counters = want;
      const keys = [...new Set([...Object.keys(before), ...Object.keys(want)])];
      const changed = keys.filter((k) => (before[k] || 0) !== (want[k] || 0));
      if (!changed.length) return { noChange: true };
      const nm = c.faceDown ? 'a face-down card' : c.name;
      const desc = Object.entries(want).map(([k, v]) => (k === '+1/+1' ? `+${v}/+${v}` : k === '-1/-1' ? `-${v}/-${v}` : `${v} ${k}`));
      addLog(game, `${actor.name} set the counters on ${nm}: ${desc.join(', ') || 'none'}.`);
      break;
    }

    case 'revealUntil': {
      if (game.reveal) fail('Finish the current reveal first.');
      const crit = {
        type: str(String(a.typeWord || '').trim(), 30),
        color: COLOR_FILTERS.includes(a.color) ? a.color : '',
        mvOp: ['<', '<=', '=', '>='].includes(a.mvOp) ? a.mvOp : '',
        mv: int(a.mv, 0, 20, 0),
        nonland: !!a.nonland,
        exclude: str(String(a.exclude || '').trim(), 40),
      };
      if (!crit.type && !crit.color && !crit.mvOp && !crit.nonland) fail('Choose at least one thing to stop at.');
      const ids = [];
      let found = null;
      while (actor.zones.library.length) {
        const c = game.cards[actor.zones.library[0]];
        detach(game, c);
        ids.push(c.id);
        c.zone = 'reveal';
        c.zp = actor.id;
        const e = { color: crit.color, mvOp: crit.mvOp, mv: crit.mv };
        const excluded = (crit.nonland && /\bLand\b/.test(currentType(c))) || (crit.exclude && (hasType(c, crit.exclude) || c.name.toLowerCase().includes(crit.exclude.toLowerCase())));
        if (!excluded && (!crit.type || hasType(c, crit.type) || c.name.toLowerCase().includes(crit.type.toLowerCase())) && matchesExtra(c, e)) {
          found = c.id;
          break;
        }
      }
      const parts = [crit.nonland && 'a nonland card', crit.type && `"${crit.type}"`, crit.color && COLOR_WORD[crit.color], crit.mvOp && `mana value ${crit.mvOp} ${crit.mv}`, crit.exclude && `not "${crit.exclude}"`].filter(Boolean);
      game.reveal = { pid: actor.id, ids, found, crit: parts.join(', ') };
      const f = found && game.cards[found];
      addLog(game, `${actor.name} revealed cards until ${parts.join(', ')}: ${ids.length} card${ids.length === 1 ? '' : 's'} revealed${f ? `, found ${f.name}` : ', nothing matched'}.`);
      break;
    }

    case 'resolveReveal': {
      const rv = game.reveal || fail('Nothing is being revealed.');
      if (rv.pid !== actor.id) fail('Only the player who revealed can decide.');
      const rest = rv.ids.filter((id) => id !== rv.found);
      const put = (id, zone, pos) => {
        const c = game.cards[id];
        c.zone = null;
        c.zp = null;
        if (zone === 'battlefield') autoPlace(game, actor.id, c, a.hint);
        placeIn(game, c, zone, actor.id, { pos });
      };
      if (a.rest === 'bottom') shuffle(rest);
      if (a.rest === 'top') for (const id of rest.slice().reverse()) put(id, 'library', 'top');
      else if (a.rest === 'hand') for (const id of rest) put(id, 'hand');
      else for (const id of rest) put(id, a.rest === 'graveyard' ? 'graveyard' : a.rest === 'exile' ? 'exile' : 'library', 'bottom');
      if (rv.found) {
        const where = ['hand', 'battlefield', 'top'].includes(a.found) ? a.found : 'hand';
        put(rv.found, where === 'top' ? 'library' : where, where === 'top' ? 'top' : undefined);
      }
      const f = rv.found && game.cards[rv.found];
      const restWhere = a.rest === 'bottom' ? 'the bottom in a random order' : a.rest === 'top' ? 'back on top' : `their ${a.rest}`;
      addLog(game, `${actor.name}: ${f ? `${f.name} went to ${a.found === 'top' ? 'the top of their library' : `their ${a.found || 'hand'}`}, ` : ''}${rest.length}${f ? ' other' : ''} card${rest.length === 1 ? '' : 's'} went to ${restWhere}.`);
      game.reveal = null;
      break;
    }

    case 'combatStart': {
      if (game.turn.active !== actor.id) fail('Only the player whose turn it is can start combat.');
      if (!game.combat) {
        game.combat = { attacker: actor.id, attacks: [], done: {} };
        game.turn.phase = 4;
        addLog(game, `${actor.name} began combat.`, { kind: 'turn' });
      }
      break;
    }

    case 'declareAttack': {
      const cb = game.combat || fail('Combat hasn\'t started.');
      if (cb.attacker !== actor.id) fail('Only the attacking player declares attackers.');
      const c = needCard(game, a.cardId);
      if (c.zone !== 'battlefield' || c.zp !== actor.id) fail('Attack with creatures you control.');
      let target;
      if (a.target && a.target.kind === 'pw') {
        const pw = needCard(game, a.target.id);
        if (pw.zone !== 'battlefield' || pw.zp === actor.id) fail('Attack an opponent\'s planeswalker or battle.');
        target = { kind: 'pw', id: pw.id };
      } else {
        const p = needPlayer(game, a.target && a.target.id);
        if (p.id === actor.id) fail("You can't attack yourself.");
        target = { kind: 'player', id: p.id };
      }
      let at = cb.attacks.find((x) => x.cardId === c.id);
      const count = c.pile ? Math.max(1, Math.min(int(a.count, 1, 999, c.pile.able), c.pile.able)) : 1;
      if (c.pile && !c.pile.able) fail(`None of the ${c.name} tokens can tap right now.`);
      if (at) {
        at.target = target;
        if (c.pile && a.count != null) at.count = count;
      } else {
        at = { id: rid(3), cardId: c.id, target, blockers: [], mods: [], ...(c.pile ? { count } : {}) };
        cb.attacks.push(at);
        for (const other of cb.attacks) other.blockers = other.blockers.filter((b) => b !== c.id);
      }
      combatChanged(game);
      return { quiet: true };
    }

    case 'removeAttack': {
      const cb = game.combat || fail('No combat.');
      const at = cb.attacks.find((x) => x.id === a.attackId || x.cardId === a.cardId);
      if (!at) break;
      if (cb.attacker !== actor.id) fail('Only the attacking player can remove attackers.');
      cb.attacks.splice(cb.attacks.indexOf(at), 1);
      combatChanged(game);
      return { quiet: true };
    }

    case 'block': {
      const cb = game.combat || fail('No combat.');
      const at = cb.attacks.find((x) => x.id === a.attackId) || fail('That attacker is gone.');
      if (defenderOf(game, at) !== actor.id) fail('Only the defending player can block that attacker.');
      const c = needCard(game, a.cardId);
      if (c.zone !== 'battlefield' || c.zp !== actor.id) fail('Block with creatures you control.');
      for (const other of cb.attacks) other.blockers = other.blockers.filter((b) => b !== c.id);
      const src = game.cards[at.cardId];
      if (src && src.pile && (at.count || 1) > 1) {
        // blocking one token from a group: it pops out as its own column
        const [one] = splitFromPile(game, src, 'able', 1);
        at.count -= 1;
        cb.attacks.splice(cb.attacks.indexOf(at) + 1, 0, { id: rid(3), cardId: one.id, target: { ...at.target }, blockers: [c.id], mods: [] });
        settlePile(game, src);
      } else at.blockers.push(c.id);
      combatChanged(game);
      return { quiet: true };
    }

    case 'unblock': {
      const cb = game.combat || fail('No combat.');
      const c = needCard(game, a.cardId);
      if (c.zp !== actor.id) fail('Only the blocking player can remove a blocker.');
      for (const at of cb.attacks) at.blockers = at.blockers.filter((b) => b !== c.id);
      combatChanged(game);
      return { quiet: true };
    }

    case 'orderBlockers': {
      const cb = game.combat || fail('No combat.');
      const at = cb.attacks.find((x) => x.id === a.attackId) || fail('That attacker is gone.');
      if (cb.attacker !== actor.id && defenderOf(game, at) !== actor.id) fail('Not your combat.');
      const order = Array.isArray(a.order) ? a.order.filter((id) => at.blockers.includes(id)) : [];
      if (order.length === at.blockers.length) at.blockers = order;
      combatChanged(game);
      return { quiet: true };
    }

    case 'combatMod': {
      const cb = game.combat || fail('No combat.');
      const at = cb.attacks.find((x) => x.id === a.attackId) || fail('That attacker is gone.');
      if (cb.attacker !== actor.id && defenderOf(game, at) !== actor.id) fail('Not your combat.');
      if (a.op === 'reset') at.mods = [];
      else if (a.op === 'x' || a.op === '+') {
        if (cb.attacker !== actor.id) fail('The attacker adds damage changes; the defender can re-order them.');
        if (at.mods.length >= 8) fail('That is a lot of modifiers!');
        at.mods.push({ op: a.op, n: a.op === 'x' ? int(a.n, 0, 10, 2) : int(a.n, -99, 99, 1) });
      } else if (a.op === 'remove') at.mods.splice(int(a.index, 0, 20, 0), 1);
      else if (a.op === 'move') {
        const i = int(a.index, 0, 20, 0);
        const j = i + (a.dir === 'left' ? -1 : 1);
        if (j >= 0 && j < at.mods.length) [at.mods[i], at.mods[j]] = [at.mods[j], at.mods[i]];
      }
      combatChanged(game);
      return { quiet: true };
    }

    case 'combatDone': {
      const cb = game.combat || fail('No combat.');
      const parts = combatParticipants(game);
      if (!parts.includes(actor.id)) fail("You're not in this combat.");
      if (a.value === false) delete cb.done[actor.id];
      else cb.done[actor.id] = true;
      if (parts.every((id) => cb.done[id])) endCombat(game, actor);
      return { quiet: true };
    }

    case 'combatCancel': {
      const cb = game.combat || fail('No combat.');
      if (cb.attacker !== actor.id) fail('Only the attacking player can cancel combat.');
      game.combat = null;
      addLog(game, `${actor.name} cancelled combat.`, { kind: 'turn' });
      break;
    }

    case 'respond': {
      const i = game.requests.findIndex((r) => r.id === a.requestId);
      if (i < 0) fail('That request is no longer waiting.');
      const r = game.requests[i];
      if (r.to !== actor.id) fail('That request is not for you.');
      game.requests.splice(i, 1);
      const from = getPlayer(game, r.from);
      if (!from) break;
      if (!a.allow) {
        addLog(game, `${actor.name} said no to ${from.name}'s request to ${r.text}.`, { kind: 'warn' });
        return { denied: true, notify: { to: from.id, text: `${actor.name} said no to: ${r.text}.` } };
      }
      addLog(game, `${actor.name} allowed ${from.name} to ${r.text}.`);
      if (r.action.type === 'undo') return { undoApproved: true, requesterId: from.id };
      const res = applyAction(game, from, r.action, { approved: true }) || {};
      return { ...res, privateFor: from.id, appliedBy: from.id, appliedType: r.action.type };
    }

    case 'cancelRequest': {
      const i = game.requests.findIndex((r) => r.id === a.requestId && r.from === actor.id);
      if (i >= 0) {
        addLog(game, `${actor.name} cancelled their request to ${game.requests[i].text}.`);
        game.requests.splice(i, 1);
      }
      break;
    }

    case 'moveZone': {
      const from = a.from;
      if (!['hand', 'graveyard', 'exile'].includes(from)) fail('Can only move all cards from hand, graveyard or exile.');
      if (!['library', 'graveyard', 'exile', 'hand'].includes(a.to) || a.to === from) fail('Bad destination.');
      const ids = actor.zones[from].slice();
      for (const id of ids) moveCard(game, actor, { cardId: id, to: a.to, pos: 'bottom' }, { quiet: true });
      if (a.to === 'library' && a.shuffle !== false) shuffleLibrary(actor);
      addLog(game, `${actor.name} moved all ${ids.length} cards from their ${from} to their ${a.to}${a.to === 'library' ? ' and shuffled' : ''}.`);
      break;
    }

    case 'life': {
      const p = needPlayer(game, a.playerId || actor.id);
      const d = int(a.delta, -1000, 1000, 0);
      if (!d) break;
      const before = p.life;
      p.life += d;
      addLog(game, `${p.id === actor.id ? '' : `${actor.name}: `}${p.name} ${d > 0 ? 'gained' : 'lost'} ${Math.abs(d)} life (${before} → ${p.life}).`, { kind: 'life' });
      break;
    }

    case 'setLife': {
      const p = needPlayer(game, a.playerId || actor.id);
      p.life = int(a.value, -9999, 9999, p.life);
      addLog(game, `${actor.name} set ${p.name}'s life to ${p.life}.`, { kind: 'life' });
      break;
    }

    case 'playerCounter': {
      const p = needPlayer(game, a.playerId || actor.id);
      const name = str(String(a.name || '').trim(), 20);
      if (!name) fail('Counter needs a name.');
      const v = (p.counters[name] || 0) + int(a.delta, -100, 100, 0);
      if (v <= 0) delete p.counters[name];
      else p.counters[name] = v;
      addLog(game, `${actor.name}: ${p.name} now has ${v > 0 ? v : 0} ${name} counter${v === 1 ? '' : 's'}.`);
      break;
    }

    case 'cmdDamage': {
      const p = needPlayer(game, a.playerId);
      const src = needCard(game, a.sourceId);
      const d = int(a.delta, -100, 100, 0);
      const before = p.cmdDamage[src.id] || 0;
      const after = Math.max(0, before + d);
      p.cmdDamage[src.id] = after;
      const applied = after - before;
      p.life -= applied;
      addLog(game, `${actor.name}: ${p.name} has taken ${after} commander damage from ${src.name} (life ${p.life}).`, { kind: 'life' });
      break;
    }

    case 'cardCounter': {
      const c = needCard(game, a.cardId);
      const name = str(String(a.name || '').trim(), 20);
      if (!name) fail('Counter needs a name.');
      const v = addCounter(c, name, int(a.delta, -100, 100, 0));
      const nm = c.faceDown ? 'face-down card' : c.name;
      if (name === '+1/+1' || name === '-1/-1')
        addLog(game, `${actor.name}: ${nm} now has ${v === 0 ? 'no +1/+1 or -1/-1 counters' : v > 0 ? `${v} +1/+1 counter${v === 1 ? '' : 's'}` : `${-v} -1/-1 counter${v === -1 ? '' : 's'}`}.`);
      else addLog(game, `${actor.name}: ${nm} now has ${Math.max(v, 0)} ${name} counter${v === 1 ? '' : 's'}.`);
      break;
    }

    case 'flip': {
      const c = needCard(game, a.cardId);
      if (!c.backImg) fail(`${c.name} doesn't have a back face. (Use "Turn face down" instead.)`);
      c.flipped = !c.flipped;
      addLog(game, `${actor.name} transformed ${c.flipped ? c.name : c.backName} into ${c.flipped ? c.backName : c.name}.`);
      break;
    }

    case 'faceDown': {
      const c = needCard(game, a.cardId);
      if (c.zone !== 'battlefield' && c.zone !== 'exile') fail('Only cards on the battlefield or in exile can be turned face down.');
      c.faceDown = !c.faceDown;
      addLog(game, `${actor.name} turned ${c.faceDown ? 'a card face down' : `${c.name} face up`}.`);
      break;
    }

    case 'note': {
      const c = needCard(game, a.cardId);
      c.note = str(String(a.text || ''), 80);
      if (c.note) addLog(game, `${actor.name} noted on ${c.faceDown ? 'a face-down card' : c.name}: "${c.note}".`);
      break;
    }

    case 'createToken': {
      const p = a.playerId ? needPlayer(game, a.playerId) : actor;
      const count = int(a.count, 1, 30, 1);
      const scryfallId = SCRYFALL_ID.test(a.scryfallId || '') ? a.scryfallId.toLowerCase() : null;
      const tpl = cleanTemplate({
        name: a.name || 'Token',
        scryfallId,
        img: a.upload ? storeImage(game, a.upload) : a.img,
        backImg: a.backImg,
        backName: a.backName,
        typeLine: a.typeLine || 'Token',
        pt: a.pt,
        scryfallUri: a.scryfallUri,
      });
      if (!tpl) fail('Token needs a name.');
      for (let i = 0; i < count; i++) {
        const c = instantiate(game, tpl, p.id, { isToken: true });
        autoPlace(game, p.id, c, a.hint);
        placeIn(game, c, 'battlefield', p.id);
        applyEtbEffects(game, c);
        autoStack(game, c);
      }
      addLog(game, `${actor.name} created ${count} ${tpl.name}${tpl.pt ? ` (${tpl.pt})` : ''} token${count === 1 ? '' : 's'}${p.id !== actor.id ? ` for ${p.name}` : ''}.`);
      break;
    }

    case 'clone': {
      const src = needCard(game, a.cardId);
      const pid = src.zone === 'battlefield' ? src.zp : actor.id;
      const count = int(a.count, 1, src.pile ? 999 : 30, 1);
      if (src.pile) {
        const st = PILE_STATES.includes(a.pileState) ? a.pileState : 'sick';
        src.pile[st] += count;
        addLog(game, `${actor.name} created ${count} more ${src.name} token${count === 1 ? '' : 's'} (${PILE_WORD[st]}). The pile has ${pileTotal(src)}.`);
        break;
      }
      for (let i = 0; i < count; i++) {
        const c = instantiate(game, src, actor.id, { isToken: true });
        c.isCommander = false;
        if (src.zone === 'battlefield') autoPlace(game, pid, c, { x: src.x + 160, y: src.y + 70 });
        else autoPlace(game, pid, c, a.hint);
        placeIn(game, c, 'battlefield', pid);
        applyEtbEffects(game, c);
      }
      addLog(game, `${actor.name} created ${count === 1 ? 'a token copy' : `${count} token copies`} of ${src.name}.`);
      break;
    }

    case 'revealTop':
      actor.revealTop = !actor.revealTop;
      addLog(game, `${actor.name} is ${actor.revealTop ? 'now' : 'no longer'} playing with the top of their library revealed.`);
      break;

    case 'revealHand':
      actor.handRevealed = !actor.handRevealed;
      addLog(game, `${actor.name} ${actor.handRevealed ? 'revealed' : 'hid'} their hand.`);
      break;

    case 'copyDeck': {
      // a private copy of someone's loaded deck (decklist, printings, art, effects, sleeves), for saving
      const p = needPlayer(game, a.playerId);
      if (!p.deck) fail(`${p.name} hasn't loaded a deck.`);
      const images = {};
      const keep = (u) => {
        if (typeof u === 'string' && UPLOAD_REF.test(u) && game.images && game.images[u.slice(4)]) images[u] = game.images[u.slice(4)];
      };
      for (const t of p.deck.cards) {
        keep(t.img);
        keep(t.backImg);
      }
      if (p.sleeve) keep(p.sleeve.backImg);
      result.private = { deckCopy: { name: p.deck.name, owner: p.name, cards: JSON.parse(JSON.stringify(p.deck.cards)), sleeve: p.sleeve ? { ...p.sleeve } : null, images } };
      result.noChange = true;
      break;
    }

    case 'viewZone': {
      // Private look at a hidden zone. The cards are returned only to the requester.
      const p = needPlayer(game, a.playerId || actor.id);
      const zone = a.zone;
      if (zone !== 'library' && zone !== 'hand') fail('Only library and hand are hidden zones.');
      if (zone === 'hand' && p.id !== actor.id && !p.handRevealed) fail(`${p.name}'s hand is hidden.`);
      const ids = p.zones[zone];
      const count = a.count ? int(a.count, 1, ids.length || 1, ids.length) : ids.length;
      const shown = ids.slice(0, count);
      if (!a.silent) {
        const whose = p.id === actor.id ? 'their' : `${p.name}'s`;
        if (zone === 'library')
          addLog(game, a.count ? `${actor.name} is looking at the top ${shown.length} of ${whose} library.` : `${actor.name} is searching ${whose} library.`);
      }
      result.private = { zone, playerId: p.id, cards: shown.map((id) => cardView(game.cards[id], actor.id, true)) };
      result.noChange = !!a.silent;
      break;
    }

    case 'passTurn': {
      if (!game.players.length) break;
      const order = turnOrder(game);
      const prev = getPlayer(game, game.turn.active);
      const prevIdx = order.indexOf(game.turn.active);
      let idx = prevIdx;
      let wrapped = false;
      for (let k = 0; k < order.length; k++) {
        idx = (idx + 1) % order.length;
        if (idx === 0) wrapped = true;
        const cand = getPlayer(game, order[idx]);
        if (cand && !cand.out) break;
      }
      const next = getPlayer(game, order[idx]);
      if (prev && game.turn.startedAt) addLog(game, `${prev.name}'s turn took ${fmtDuration(Date.now() - game.turn.startedAt)}.`, { kind: 'time' });
      game.turn.active = next.id;
      game.combat = null;
      game.turn.number += 1;
      game.turn.round = (game.turn.round || 1) + (wrapped ? 1 : 0);
      game.turn.seat = idx + 1;
      game.turn.startedAt = Date.now();
      game.turn.phase = 0;
      addLog(game, `— Turn ${game.turn.round}.${game.turn.seat}: ${next.name}'s turn —`, { kind: 'turn', head: true });
      if (game.settings.autoUntap) {
        for (const id of next.zones.battlefield) game.cards[id].tapped = false;
        game.turn.phase = 1;
      }
      // token piles ask before their tapped / summoning-sick tokens become able to tap
      for (const id of next.zones.battlefield) {
        const c = game.cards[id];
        if (c && c.pile) c.pilePrompt = { tapped: c.pile.tapped > 0, sick: c.pile.sick > 0 };
      }
      if (game.settings.autoDraw) {
        if (drawCards(game, next, 1)) addLog(game, `${next.name} drew for the turn.`);
        else addLog(game, `${next.name} has no cards left to draw!`, { kind: 'warn' });
        game.turn.phase = 3;
      }
      break;
    }

    case 'setPhase':
      game.turn.phase = int(a.phase, 0, PHASES.length - 1, game.turn.phase);
      if (game.turn.phase === 4 && actor.id === game.turn.active && !game.combat) {
        game.combat = { attacker: actor.id, attacks: [], done: {} };
        addLog(game, `${actor.name} began combat.`, { kind: 'turn' });
      }
      break;

    case 'setActive': {
      const p = needPlayer(game, a.playerId);
      game.turn.active = p.id;
      addLog(game, `${actor.name} made it ${p.name}'s turn.`, { kind: 'turn' });
      break;
    }

    case 'roll': {
      const sides = int(a.sides, 2, 1000, 20);
      addLog(game, `${actor.name} rolled a d${sides}: ${randomInt(sides) + 1}`, { kind: 'roll' });
      break;
    }

    case 'coin':
      addLog(game, `${actor.name} flipped a coin: ${randomInt(2) ? 'Heads' : 'Tails'}`, { kind: 'roll' });
      break;

    case 'chat': {
      const text = str(String(a.text || '').trim(), 300);
      // a GIF: either one the host stored for this session (gif:<id>) or a link from a GIF site
      let gif = null;
      if (typeof a.gif === 'string' && /^gif:[0-9a-f]{6,16}$/.test(a.gif)) gif = a.gif;
      else if (typeof a.gif === 'string' && a.gif.length < 500 && GIF_HOSTS.test(a.gif)) gif = a.gif;
      if (!text && !gif) break;
      addLog(game, text, { kind: 'chat', who: actor.name, color: actor.color, ...(gif ? { gif } : {}) });
      break;
    }

    case 'loadDeck': {
      const deck = a.deck || {};
      const res = resolveDeckUploads(game, deck);
      const cards = res.cards.map(cleanTemplate).filter(Boolean);
      const total = cards.reduce((s, c) => s + c.qty, 0);
      if (!total) fail('That deck has no cards.');
      if (total > MAX_DECK_CARDS) fail(`Decks are limited to ${MAX_DECK_CARDS} cards.`);
      actor.deck = { name: str(deck.name, 80) || 'Deck', cards };
      actor.deckName = actor.deck.name;
      actor.sleeve = res.sleeve;
      buildDeck(game, actor);
      tidyImages(game);
      addLog(game, `${actor.name} loaded the deck "${actor.deckName}" (${total} cards).`);
      break;
    }

    case 'startGame': {
      const withDecks = game.players.filter((p) => p.deck);
      if (!withDecks.length) fail('Load a deck first.');
      const missing = game.players.filter((p) => !p.deck);
      if (missing.length) fail(`Waiting for ${missing.map((p) => p.name).join(' and ')} to choose a deck.`);
      game.stack = [];
      for (const p of game.players) {
        resetPlayerState(game, p);
        buildDeck(game, p);
        drawCards(game, p, 7);
      }
      // leftover tokens / cards of players without decks
      for (const c of Object.values(game.cards)) if (!getPlayer(game, c.owner)) destroyCard(game, c);
      game.dice = {};
      game.requests = [];
      game.combat = null;
      game.reveal = null;
      game.order = [];
      game.turn = { active: null, number: 1, phase: 0, round: 1, seat: 1 };
      game.winner = null;
      for (const p of game.players) p.out = false;
      game.setup = { stage: 'mulligan', rollers: withDecks.map((p) => p.id), kept: {}, mulls: {}, results: {}, eligible: [], anims: {}, round: 1 };
      addLog(game, `${actor.name} started a new game. Everyone shuffled and drew 7. Mulligan or keep!`, { kind: 'turn' });
      break;
    }

    case 'setting': {
      const k = a.key;
      if (k === 'autoUntap' || k === 'autoDraw') game.settings[k] = !!a.value;
      else if (k === 'startingLife') game.settings.startingLife = int(a.value, 1, 999, game.settings.startingLife);
      else fail('Unknown setting.');
      addLog(game, `${actor.name} changed setting ${k} to ${game.settings[k]}.`);
      break;
    }

    case 'removePlayer': {
      const p = needPlayer(game, a.playerId);
      removeOwnedCards(game, p.id);
      // cards they controlled but didn't own go back to their owners' battlefields
      for (const id of p.zones.battlefield.slice()) {
        const c = game.cards[id];
        if (c) moveCard(game, actor, { cardId: id, to: 'battlefield', playerId: c.owner }, { quiet: true });
      }
      game.players.splice(game.players.indexOf(p), 1);
      game.order = game.order.filter((x) => x !== p.id);
      game.requests = game.requests.filter((r) => r.from !== p.id && r.to !== p.id);
      for (const d of Object.values(game.dice)) if (d.owner === p.id) delete game.dice[d.id];
      if (game.setup) {
        game.setup.rollers = game.setup.rollers.filter((x) => x !== p.id);
        game.setup.eligible = game.setup.eligible.filter((x) => x !== p.id);
      }
      if (game.turn.active === p.id) game.turn.active = game.players[0] ? game.players[0].id : null;
      addLog(game, `${actor.name} removed ${p.name} from the game.`);
      break;
    }

    case 'stackInsert': {
      const c = needCard(game, a.cardId);
      const target = needCard(game, a.targetId);
      if (c.zone !== 'battlefield' || target.zone !== 'battlefield') fail('Both cards need to be on the battlefield.');
      if (c.zp !== target.zp) fail('Stacks are made on one battlefield.');
      if (!stackable(c) || !stackable(target)) fail('Only lands and artifacts stack.');
      if (c.id === target.id) break;
      const own = stackOf(game, c);
      const tst = stackOf(game, target);
      if (own && tst && own.sid === tst.sid) {
        // re-ordering inside the same stack
        const arr = own.arr.filter((id) => id !== c.id);
        const anchor = { x: game.cards[own.arr[0]].x, y: game.cards[own.arr[0]].y };
        arr.splice(Math.max(0, Math.min(arr.length, int(a.index, 0, 99, 0))), 0, c.id);
        own.p.stacks[own.sid] = arr;
        layoutStack(game, own.p, own.sid, anchor);
        return { quiet: true };
      }
      let ids = [c.id];
      if (own && own.arr[0] === c.id && !a.single) {
        ids = own.arr.slice(); // dragging a whole stack
        delete own.p.stacks[own.sid];
      } else if (own) unstack(game, c);
      for (const x of Object.values(game.cards)) if (ids.includes(x.attachedTo)) x.attachedTo = null;
      for (const id of ids) game.cards[id].attachedTo = null;
      stackInsert(game, ids, target, int(a.index, 0, 99, 0));
      return { quiet: true };
    }

    case 'stackBreak': {
      const c = needCard(game, a.cardId);
      if (c.zone !== 'battlefield') fail('Card is not on the battlefield.');
      unstack(game, c);
      if (Number.isFinite(Number(a.x)) && Number.isFinite(Number(a.y))) {
        c.x = num(a.x, 0, TABLE_W - CARD_W, c.x);
        c.y = num(a.y, 0, TABLE_H - CARD_H, c.y);
      }
      const bf = getPlayer(game, c.zp).zones.battlefield;
      bf.splice(bf.indexOf(c.id), 1);
      bf.push(c.id);
      return { quiet: true };
    }

    case 'makePile': {
      const c = needCard(game, a.cardId);
      if (!pileable(c) && !c.pile) fail('Only plain tokens (no counters, bonuses or notes) can go in a pile.');
      const p = getPlayer(game, c.zp);
      const mates = p.zones.battlefield.map((id) => game.cards[id]).filter((x) => x && x.id !== c.id && sameToken(x, c) && (pileable(x) || x.pile));
      const host = c.pile ? c : mates.find((x) => x.pile) || c;
      const all = [c, ...mates].filter((x) => x !== host);
      if (!host.pile) {
        unstack(game, host);
        host.pile = { able: host.tapped ? 0 : 1, tapped: host.tapped ? 1 : 0, sick: 0 };
        host.tapped = false;
      }
      for (const x of all) {
        if (x.pile) for (const k of PILE_STATES) host.pile[k] += x.pile[k];
        else host.pile[x.tapped ? 'tapped' : 'able'] += 1;
        leaveCombat(game, x.id);
        destroyCard(game, x);
      }
      addLog(game, `${actor.name} made a pile of ${pileTotal(host)} ${host.name} tokens.`);
      break;
    }

    case 'pileMove': {
      const c = needCard(game, a.cardId);
      if (!c.pile) fail('That is not a pile.');
      if (!PILE_STATES.includes(a.from) || !PILE_STATES.includes(a.to) || a.from === a.to) fail('Pick where they move from and to.');
      const n = Math.min(int(a.n, 1, 999, 1), c.pile[a.from]);
      if (!n) fail(`No ${c.name} tokens are ${PILE_WORD[a.from]}.`);
      c.pile[a.from] -= n;
      c.pile[a.to] += n;
      if (a.from === 'tapped' && c.pilePrompt) c.pilePrompt.tapped = false;
      if (a.from === 'sick' && c.pilePrompt) c.pilePrompt.sick = false;
      addLog(game, `${actor.name}: ${n} ${c.name} token${n === 1 ? '' : 's'} moved from ${PILE_WORD[a.from]} to ${PILE_WORD[a.to]}.`);
      settlePile(game, c);
      break;
    }

    case 'pileSplit': {
      const c = needCard(game, a.cardId);
      if (!c.pile) fail('That is not a pile.');
      const from = PILE_STATES.includes(a.from) ? a.from : PILE_STATES.find((k) => c.pile[k] > 0);
      const made = splitFromPile(game, c, from, int(a.n, 1, 50, 1));
      addLog(game, `${actor.name} took ${made.length} ${c.name} token${made.length === 1 ? '' : 's'} out of the pile.`);
      settlePile(game, c);
      result.split = made.map((t) => t.id);
      break;
    }

    case 'pilePrompt': {
      const c = needCard(game, a.cardId);
      if (!c.pile || !c.pilePrompt) break;
      const which = a.which === 'sick' ? 'sick' : 'tapped';
      c.pilePrompt[which] = false;
      if (a.yes && c.pile[which]) {
        const n = c.pile[which];
        c.pile.able += n;
        c.pile[which] = 0;
        addLog(game, `${actor.name}: ${n} ${c.name} token${n === 1 ? '' : 's'} can tap again.`);
      } else return { quiet: true };
      break;
    }

    case 'rng': {
      let lo = int(a.min, -100000, 100000, 1);
      let hi = int(a.max, -100000, 100000, 6);
      if (hi < lo) [lo, hi] = [hi, lo];
      const value = lo + randomInt(hi - lo + 1);
      const mine = Object.values(game.dice).filter((d) => d.owner === actor.id);
      if (mine.length >= 4) for (const d of mine.slice(0, mine.length - 3)) delete game.dice[d.id];
      const id = rid(3);
      const hx = a.hint && Number.isFinite(Number(a.hint.x)) ? Number(a.hint.x) : TABLE_W / 2;
      const hy = a.hint && Number.isFinite(Number(a.hint.y)) ? Number(a.hint.y) : TABLE_H / 2;
      game.dice[id] = { id, owner: actor.id, kind: 'rng', min: lo, max: hi, value, seq: game.nextSeq++, x: num(hx - 45, 0, TABLE_W - 90, 0), y: num(hy - 35, 0, TABLE_H - 70, 0) };
      addLog(game, `${actor.name} rolled a random number from ${lo} to ${hi}: ${value}`, { kind: 'roll', showAt: Date.now() + RNG_ANIM_MS + 200 });
      break;
    }

    case 'highlight': {
      const c = needCard(game, a.cardId);
      c.hl = (c.hl || []).filter((id) => getPlayer(game, id));
      const i = c.hl.indexOf(actor.id);
      if (a.value === false || (a.value !== true && i >= 0)) {
        if (i >= 0) c.hl.splice(i, 1);
      } else if (i < 0) c.hl.push(actor.id);
      return { quiet: true };
    }

    case 'libraryBottom': {
      // put some cards from the top of your library on the bottom in a random order (after peeking)
      const want = new Set((Array.isArray(a.cardIds) ? a.cardIds : []).slice(0, 100));
      const ids = actor.zones.library.filter((id) => want.has(id));
      if (!ids.length) break;
      actor.zones.library = actor.zones.library.filter((id) => !want.has(id)).concat(shuffle(ids.slice()));
      addLog(game, `${actor.name} put ${ids.length} card${ids.length === 1 ? '' : 's'} on the bottom of their library in a random order.`);
      break;
    }

    case 'updateDeckArt': {
      // swap in new art / printings / effects from an edited deck without touching the board
      if (!actor.deck) fail('Load a deck first.');
      const deck = a.deck || {};
      const res = resolveDeckUploads(game, deck);
      const cards = res.cards.map(cleanTemplate).filter(Boolean);
      const count = (list) => {
        const m = {};
        for (const c of list) m[c.name] = (m[c.name] || 0) + c.qty;
        return m;
      };
      const was = count(actor.deck.cards);
      const now = count(cards);
      const names = new Set([...Object.keys(was), ...Object.keys(now)]);
      const diff = [...names].filter((n) => was[n] !== now[n]);
      if (diff.length) {
        tidyImages(game);
        fail(`The card list is different (${diff.slice(0, 4).join(', ')}${diff.length > 4 ? '…' : ''}). Only art, printings and effects can be updated mid-game.`);
      }
      const byName = {};
      for (const t of cards) byName[t.name] = t;
      for (const t of actor.deck.cards) {
        const n = byName[t.name];
        if (!n) continue;
        for (const k of ['img', 'backImg', 'scryfallId', 'set', 'cn', 'scryfallUri', 'effects']) t[k] = n[k];
      }
      let changed = 0;
      for (const c of Object.values(game.cards)) {
        if (c.owner !== actor.id || c.isToken) continue;
        const n = byName[c.name];
        if (!n) continue;
        for (const k of ['img', 'backImg', 'scryfallId', 'set', 'cn', 'scryfallUri']) c[k] = n[k];
        c.effects = JSON.parse(JSON.stringify(n.effects || []));
        changed++;
      }
      actor.sleeve = res.sleeve;
      tidyImages(game);
      addLog(game, `${actor.name} updated their deck's art and printings (${changed} cards).`);
      break;
    }

    case 'setTokenImage': {
      const c = needCard(game, a.cardId);
      if (!c.isToken) fail('Only tokens can have an uploaded picture.');
      const ref = a.upload ? storeImage(game, a.upload) : null;
      if (c.flipped && c.backName) c.backImg = ref;
      else c.img = ref;
      tidyImages(game);
      addLog(game, `${actor.name} ${ref ? 'gave' : 'removed the picture from'} ${c.name}${ref ? ' a new picture' : ''}.`);
      break;
    }

    case 'revealX': {
      if (game.reveal) fail('Finish the current reveal first.');
      const n = int(a.n, 1, 60, 1);
      const ids = actor.zones.library.slice(0, n);
      if (!ids.length) fail('Your library is empty.');
      for (const id of ids) {
        const c = game.cards[id];
        detach(game, c);
        c.zone = 'reveal';
        c.zp = actor.id;
      }
      game.reveal = { pid: actor.id, ids, found: null, crit: '', kind: 'x' };
      addLog(game, `${actor.name} revealed the top ${ids.length} of their library: ${ids.map((id) => game.cards[id].name).join(', ')}.`);
      break;
    }

    case 'setCastCount': {
      const c = needCard(game, a.cardId);
      if (!c.isCommander) fail('Only commanders have commander tax.');
      const n = int(a.count, 0, 99, c.castCount);
      if (n === c.castCount) return { noChange: true };
      c.castCount = n;
      addLog(game, `${actor.name} set ${c.name}'s commander tax to {${n * 2}} (cast ${n} time${n === 1 ? '' : 's'} before).`);
      break;
    }

    case 'setAutoStack':
      actor.autoStack = !!a.value;
      return { quiet: true };

    case 'setPlayerColor': {
      const col = String(a.color || '');
      if (!/^#[0-9a-f]{6}$/i.test(col)) fail('Pick a colour.');
      actor.color = col.toLowerCase();
      return { quiet: true };
    }

    case 'editCard': {
      const c = needCard(game, a.cardId);
      const back = c.flipped && !!c.backName;
      const f = back ? { name: 'backName', typeLine: 'backTypeLine', pt: 'backPt', oracle: 'backOracle' } : { name: 'name', typeLine: 'typeLine', pt: 'pt', oracle: 'oracle' };
      const changes = [];
      const set = (key, val, label) => {
        if (val === undefined) return;
        const v = typeof val === 'string' ? val : '';
        if ((c[key] || '') === v) return;
        changes.push(`${label} ${c[key] || '—'} → ${v || '—'}`);
        c[key] = v || (key === 'pt' || key === 'backPt' || key === 'loyalty' ? null : '');
      };
      const oldName = c[f.name];
      if (a.name !== undefined) {
        const nm = str(String(a.name).trim(), 150);
        if (!nm) fail('A card needs a name.');
        set(f.name, nm, 'name');
      }
      if (a.typeLine !== undefined) set(f.typeLine, str(String(a.typeLine).trim(), 150), 'type');
      if (a.pt !== undefined) {
        const pt = str(String(a.pt).replace(/\s+/g, ''), 12);
        if (pt && !/^[-+*\dX]+\/[-+*\dX]+$/i.test(pt)) fail('Power/toughness looks like 2/3.');
        set(f.pt, pt, 'P/T');
      }
      if (a.loyalty !== undefined) set('loyalty', str(String(a.loyalty).trim(), 6), 'loyalty');
      let clickChanged = false;
      if (a.clickTap !== undefined && !!a.clickTap !== !!c.clickTap) {
        // a click preference: every copy (and the deck) follows it, quietly
        for (const x of Object.values(game.cards)) if (x.owner === c.owner && x.name === c.name) x.clickTap = !!a.clickTap;
        const op = getPlayer(game, c.owner);
        for (const t of (op && op.deck && op.deck.cards) || []) if (t.name === c.name) t.clickTap = !!a.clickTap;
        clickChanged = true;
      }
      if (a.oracle !== undefined) {
        const o = str(String(a.oracle), 1500);
        if ((c[f.oracle] || '') !== o) {
          c[f.oracle] = o;
          changes.push('rules text');
        }
      }
      if (!changes.length) return clickChanged ? { quiet: true } : { noChange: true };
      c.edited = true;
      addLog(game, `${actor.name} edited ${c.faceDown ? 'a face-down card' : oldName}: ${changes.join(', ')}.`);
      break;
    }

    case 'setOut': {
      const out = a.value !== false;
      if (!!actor.out === out) break;
      actor.out = out;
      addLog(game, out ? `${actor.name} is out of the game.` : `${actor.name} is back in the game.`, { kind: 'warn' });
      const inGame = game.players.filter((p) => p.deck);
      const alive = inGame.filter((p) => !p.out);
      if (inGame.length >= 2 && alive.length === 1) {
        game.winner = { id: alive[0].id, seq: game.nextSeq++, losers: inGame.filter((p) => p.out).map((p) => p.id) };
        addLog(game, `${alive[0].name} wins the game!`, { kind: 'turn', head: true });
      } else if (game.winner && alive.length !== 1) game.winner = null;
      if (out && game.combat && combatParticipants(game).includes(actor.id) && game.combat.attacker === actor.id) game.combat = null;
      break;
    }

    default:
      fail(`Unknown action "${t}".`);
  }
  return result;
}

/* ---------------------------------------------------------------- views */

function cardView(c, viewerId, forceVisible = false, stats = null) {
  const base = {
    id: c.id,
    owner: c.owner,
    zone: c.zone,
    zp: c.zp,
    tapped: c.tapped,
    counters: c.counters,
    x: c.x,
    y: c.y,
    isToken: c.isToken,
    faceDown: c.faceDown,
    note: c.note,
    attachedTo: c.attachedTo || null,
    hl: c.hl || [],
  };
  const hidden = !forceVisible && c.faceDown && c.owner !== viewerId && c.zp !== viewerId;
  if (hidden) return { ...base, hidden: true };
  return {
    ...base,
    name: c.name,
    img: c.img,
    backImg: c.backImg,
    backName: c.backName,
    flipped: c.flipped,
    typeLine: c.typeLine,
    pt: c.pt,
    backPt: c.backPt,
    loyalty: c.loyalty,
    cmc: c.cmc,
    colors: c.colors,
    backTypeLine: c.backTypeLine,
    manaCost: c.manaCost,
    oracle: c.oracle,
    backOracle: c.backOracle,
    effects: c.effects,
    ptMod: c.ptMod,
    stats: stats ? stats[c.id] || null : null,
    scryfallUri: c.scryfallUri,
    scryfallId: c.scryfallId,
    set: c.set,
    cn: c.cn,
    isCommander: c.isCommander,
    castCount: c.castCount,
    tokens: c.tokens,
    edited: !!c.edited,
    clickTap: !!c.clickTap,
    hl: c.hl || [],
    pile: c.pile || null,
    pilePrompt: c.pilePrompt || null,
    extraTypes: c.extraTypes || [],
  };
}

function viewFor(game, viewerId, connectedIds = new Set()) {
  const cards = {};
  const stats = computeStats(game);
  const add = (id) => {
    const c = game.cards[id];
    if (c) cards[id] = cardView(c, viewerId, false, stats);
  };
  const players = game.players.map((p) => {
    const zones = {};
    for (const z of ['graveyard', 'exile', 'command', 'battlefield']) {
      zones[z] = p.zones[z].slice();
      zones[z].forEach(add);
    }
    const handVisible = p.id === viewerId || p.handRevealed;
    zones.hand = handVisible ? p.zones.hand.slice() : null;
    if (zones.hand) zones.hand.forEach(add);
    let topCard = null;
    if (p.revealTop && p.zones.library.length) {
      topCard = p.zones.library[0];
      add(topCard);
    }
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      life: p.life,
      counters: p.counters,
      cmdDamage: p.cmdDamage,
      revealTop: p.revealTop,
      handRevealed: p.handRevealed,
      deckName: p.deckName,
      bfColor: p.bfColor || null,
      out: !!p.out,
      autoStack: !!p.autoStack,
      sleeve: p.sleeve || null,
      zonePos: zonePos(p),
      stacks: Object.values(p.stacks || {}).map((arr) => arr.slice()),
      shuffleSeq: p.shuffleSeq || 0,
      handCount: p.zones.hand.length,
      libraryCount: p.zones.library.length,
      topCard,
      zones,
      connected: connectedIds.has(p.id),
    };
  });
  game.stack.forEach(add);
  if (game.reveal) game.reveal.ids.forEach(add);
  let combat = null;
  if (game.combat) {
    combat = {
      attacker: game.combat.attacker,
      done: game.combat.done,
      participants: combatParticipants(game),
      attacks: game.combat.attacks.map((at) => ({ ...at, defender: defenderOf(game, at), dmg: attackDamage(game, at, stats) })),
    };
    for (const at of game.combat.attacks) {
      add(at.cardId);
      at.blockers.forEach(add);
      if (at.target.kind === 'pw') add(at.target.id);
    }
  }
  // commanders referenced by commander damage stay visible even if they move to hidden zones
  for (const p of game.players) for (const id of Object.keys(p.cmdDamage)) if (game.cards[id] && !cards[id]) {
    const c = game.cards[id];
    cards[id] = { id, name: c.name, img: c.img, owner: c.owner, zone: c.zone, zp: c.zp, counters: {}, offstage: true };
  }
  return {
    id: game.id,
    name: game.name,
    format: game.format,
    version: game.version,
    settings: game.settings,
    turn: game.turn,
    order: turnOrder(game),
    setup: game.setup,
    winner: game.winner || null,
    // the viewer's own deck: its pictures can be loaded before they're drawn
    myDeckImgs: (() => {
      const me = game.players.find((p) => p.id === viewerId);
      const out = [];
      for (const t of (me && me.deck && me.deck.cards) || []) for (const u of [t.img, t.backImg]) if (u && !out.includes(u)) out.push(u);
      return out;
    })(),
    now: Date.now(),
    combat,
    reveal: game.reveal,
    dice: game.dice,
    requests: game.requests
      .filter((r) => r.from === viewerId || r.to === viewerId)
      .map((r) => ({ id: r.id, from: r.from, to: r.to, text: r.text, t: r.t, type: r.action.type })),
    tray: { w: TRAY_W, h: TRAY_H },
    phases: PHASES,
    you: viewerId,
    players,
    stack: game.stack.slice(),
    cards,
    log: game.log.slice(-200),
    table: { w: TABLE_W, h: TABLE_H, cardW: CARD_W, cardH: CARD_H },
  };
}

function summary(game) {
  return {
    id: game.id,
    name: game.name,
    format: game.format,
    createdAt: game.createdAt,
    updatedAt: game.updatedAt,
    players: game.players.map((p) => p.name),
    full: game.players.length >= MAX_PLAYERS,
  };
}

/** Bring a game saved by an older version up to date (adds any missing fields). */
function upgradeGame(g) {
  if (!g || typeof g !== 'object') return g;
  g.settings = { startingLife: g.format === 'standard' ? 20 : 40, autoUntap: true, autoDraw: true, ...(g.settings || {}) };
  if (!Array.isArray(g.order)) g.order = [];
  if (g.setup === undefined) g.setup = null;
  if (!g.dice || typeof g.dice !== 'object') g.dice = {};
  if (!Array.isArray(g.requests)) g.requests = [];
  if (!Array.isArray(g.stack)) g.stack = [];
  if (!Array.isArray(g.log)) g.log = [];
  if (!g.nextSeq) g.nextSeq = 1;
  if (!g.nextLogId) g.nextLogId = (g.log.length ? g.log[g.log.length - 1].id : 0) + 1;
  if (!g.turn) g.turn = { active: null, number: 1, phase: 0 };
  if (!g.cards) g.cards = {};
  if (g.combat === undefined) g.combat = null;
  if (g.reveal === undefined) g.reveal = null;
  if (g.winner === undefined) g.winner = null;
  if (!g.images || typeof g.images !== 'object') g.images = {};
  if (!g.turn.round) {
    const order = (g.order || []).length ? g.order : (g.players || []).map((p) => p.id);
    const n = Math.max(1, order.length);
    g.turn.round = Math.floor(((g.turn.number || 1) - 1) / n) + 1;
    g.turn.seat = Math.max(1, order.indexOf(g.turn.active) + 1);
  }
  if (!g.turn.startedAt) g.turn.startedAt = Date.now();
  if (!g.planeV || g.planeV < PLANE_V) {
    // older versions used a small 1600x700 table; centre those cards on the big plane
    for (const c of Object.values(g.cards)) if (c.zone === 'battlefield') {
      c.x = (c.x || 0) + 2200;
      c.y = (c.y || 0) + 1650;
    }
    for (const d of Object.values(g.dice || {})) {
      d.x += 2200;
      d.y += 1650;
      delete d.rx;
    }
    g.planeV = PLANE_V;
  }
  for (const p of g.players || []) {
    if (p.bfColor === undefined) p.bfColor = null;
    if (!p.stacks || typeof p.stacks !== 'object') p.stacks = {};
    p.out = !!p.out;
    p.autoStack = !!p.autoStack;
    if (!p.counters) p.counters = {};
    if (!p.cmdDamage) p.cmdDamage = {};
    if (!p.zones) p.zones = {};
    for (const z of PLAYER_ZONES) if (!Array.isArray(p.zones[z])) p.zones[z] = [];
    if (p.deck && Array.isArray(p.deck.cards)) p.deck.cards = p.deck.cards.map((t) => cleanTemplate(t)).filter(Boolean);
  }
  for (const c of Object.values(g.cards)) {
    if (!c.counters) c.counters = {};
    if (!Array.isArray(c.effects)) c.effects = [];
    if (!c.ptMod) c.ptMod = { p: 0, t: 0 };
    if (c.attachedTo === undefined) c.attachedTo = null;
    for (const k of ['oracle', 'backOracle', 'manaCost', 'backTypeLine', 'typeLine', 'note']) if (typeof c[k] !== 'string') c[k] = '';
    if (!Array.isArray(c.tokens)) c.tokens = [];
    if (!Array.isArray(c.extraTypes)) c.extraTypes = [];
  }
  return g;
}

const api = {
  upgradeGame,
  createGame,
  joinGame,
  applyAction,
  viewFor,
  summary,
  imageFromId,
  GameError,
  PHASES,
  MAX_PLAYERS,
  rid,
  makeCode,
  simulateDie,
  dieRegion,
  cardKeywords,
  attackDamage,
  describeEffect,
  cleanEffects,
  computeStats,
  needsPermission,
  createRequest,
  UNDO_BARRIERS,
  REACTIONS,
  STACK_STEP,
  BF_ZONES,
  zonePos,
  UPLOAD_REF,
  DRIVE_IMG,
  sharesCreatureType,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.MTGEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
