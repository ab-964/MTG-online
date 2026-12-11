/* MTG Tabletop — deck viewer / editor (from the lobby: "View decks").
 * Decks grid → a deck's cards (grouped like Archidekt) → per card: printing, custom art, effects.
 * Custom art lives in the browser database (MTGLibrary); decks keep small references to it:
 *   card.art / card.backArt = { kind: 'local', id } | { kind: 'drive', driveId }
 *   deck.cover = card name, deck.sleeve = { backColor, backArt, inner }
 */
(function () {
  'use strict';

  const U = window.MTGUI;
  const L = window.MTGLibrary;
  const I = window.MTGImporter;
  const { $, esc, toast, dialog, confirmBox, askText } = U;

  /* ------------------------------------------------------------ helpers */

  const typeGroup = (c) => {
    const t = c.typeLine || '';
    if (c.isCommander) return 'Commander';
    for (const [k, label] of [
      ['Creature', 'Creatures'],
      ['Planeswalker', 'Planeswalkers'],
      ['Battle', 'Battles'],
      ['Instant', 'Instants'],
      ['Sorcery', 'Sorceries'],
      ['Artifact', 'Artifacts'],
      ['Enchantment', 'Enchantments'],
      ['Land', 'Lands'],
    ])
      if (new RegExp(`\\b${k}\\b`).test(t)) return label;
    return 'Other';
  };
  const TYPE_ORDER = ['Commander', 'Creatures', 'Planeswalkers', 'Battles', 'Instants', 'Sorceries', 'Artifacts', 'Enchantments', 'Lands', 'Other'];
  const COLOR_NAME = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
  const colorGroup = (c) => {
    const cols = c.colors || [];
    if (/\bLand\b/.test(c.typeLine || '')) return 'Lands';
    if (!cols.length) return 'Colorless';
    if (cols.length > 1) return 'Multicolor';
    return COLOR_NAME[cols[0]] || 'Other';
  };
  const COLOR_ORDER = ['White', 'Blue', 'Black', 'Red', 'Green', 'Multicolor', 'Colorless', 'Lands', 'Other'];
  const mvGroup = (c) => (/\bLand\b/.test(c.typeLine || '') ? 'Lands' : c.cmc == null ? 'Unknown' : c.cmc >= 7 ? 'Mana value 7+' : `Mana value ${c.cmc}`);

  function grouped(cards, sort) {
    const byName = (a, b) => a.name.localeCompare(b.name);
    if (sort === 'name') return [['All cards', cards.slice().sort(byName)]];
    const key = sort === 'color' ? colorGroup : sort === 'mv' ? mvGroup : typeGroup;
    const m = new Map();
    for (const c of cards) {
      const k = key(c);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(c);
    }
    const order = sort === 'color' ? COLOR_ORDER : sort === 'mv' ? null : TYPE_ORDER;
    const keys = [...m.keys()].sort((a, b) => {
      if (order) return order.indexOf(a) - order.indexOf(b);
      const na = a === 'Lands' ? 99 : a === 'Unknown' ? 98 : Number.parseInt(a.replace(/\D/g, ''), 10);
      const nb = b === 'Lands' ? 99 : b === 'Unknown' ? 98 : Number.parseInt(b.replace(/\D/g, ''), 10);
      return na - nb;
    });
    return keys.map((k) => [k, m.get(k).sort(sort === 'mv' || sort === 'color' ? (a, b) => (a.cmc || 0) - (b.cmc || 0) || byName(a, b) : byName)]);
  }

  /** Thumbnails: resolve local art once and keep it. */
  const artCache = new Map();
  async function srcFor(ref) {
    if (!ref) return null;
    const key = ref.kind === 'drive' ? `d:${ref.driveId}` : `l:${ref.id}`;
    if (!artCache.has(key)) artCache.set(key, await L.artSrc(ref));
    return artCache.get(key);
  }
  async function cardSrc(c) {
    return (c.art && (await srcFor(c.art))) || c.img || null;
  }

  const decks = () => U.savedDecks();
  function saveDeck(deck) {
    const list = decks();
    const i = list.findIndex((d) => d.name === deck.name);
    if (i >= 0) list[i] = deck;
    else list.unshift(deck);
    if (!U.saveDecks(list)) toast("Couldn't save: this browser's quick storage is full. Delete old games in the lobby.", 'error');
  }

  const cover = (deck) => deck.cards.find((c) => c.name === deck.cover) || deck.cards.find((c) => c.isCommander) || deck.cards[0];

  function deckText(deck) {
    const line = (c) => `${c.qty || 1}x ${c.name}${c.set ? ` (${c.set})` : ''}${c.cn ? ` ${c.cn}` : ''}`;
    const cmd = deck.cards.filter((c) => c.isCommander);
    const rest = deck.cards.filter((c) => !c.isCommander).sort((a, b) => a.name.localeCompare(b.name));
    return `${cmd.length ? `Commander\n${cmd.map(line).join('\n')}\n\nDeck\n` : ''}${rest.map(line).join('\n')}`;
  }

  /* ----------------------------------------------- shell (full screen) */

  let state = { view: 'decks', deck: null, sort: 'type' };
  const flippedTiles = new Set(); // double-faced cards showing their back in the grid

  function shell() {
    let el = $('#decks');
    if (!el) {
      el = document.createElement('div');
      el.id = 'decks';
      el.className = 'decks';
      document.body.appendChild(el);
      el.addEventListener('click', onClick);
      el.addEventListener('change', onChange);
      el.addEventListener('input', (e) => {
        if (e.target.id === 'dk-color') e.target.parentElement.style.background = e.target.value;
      });
      el.addEventListener('dragover', (e) => {
        if (state.view !== 'deck') return;
        e.preventDefault();
        el.classList.add('drop-over');
      });
      el.addEventListener('dragleave', (e) => {
        if (e.target === el) el.classList.remove('drop-over');
      });
      el.addEventListener('drop', (e) => {
        if (state.view !== 'deck') return;
        e.preventDefault();
        el.classList.remove('drop-over');
        importFiles([...(e.dataTransfer.files || [])]);
      });
    }
    el.hidden = false;
    return el;
  }

  function open() {
    state = { view: 'decks', deck: null, sort: state.sort || 'type' };
    L.persist();
    draw();
  }
  function close() {
    const el = $('#decks');
    if (el) el.hidden = true;
  }

  async function draw() {
    const el = shell();
    const tabs = `<div class="dk-tabs">${[
      ['decks', 'Decks'],
      ['collection', 'Collection'],
      ['arts', 'Custom art'],
    ]
      .map(([k, l]) => `<button class="dk-tab ${state.view === k || (k === 'decks' && state.view === 'deck') ? 'on' : ''}" data-tab="${k}">${l}</button>`)
      .join('')}</div>`;
    const head = `<header class="dk-head"><button class="btn ghost" data-dk="close">‹ Lobby</button><h2>Your decks</h2>${tabs}<span class="spacer"></span>
      <button class="btn small" data-dk="export" title="Decks, effects, custom art and collection in one file">Export backup</button>
      <label class="btn small file-btn">Import backup<input type="file" id="dk-import" accept=".json,application/json" hidden></label></header>`;
    let body = '';
    if (state.view === 'decks') body = await decksHTML();
    else if (state.view === 'deck') body = await deckHTML();
    else if (state.view === 'collection') body = await collectionHTML();
    else body = await artsHTML();
    el.innerHTML = `${head}<div class="dk-body">${body}</div>`;
    const u = await L.usage();
    if (u && u.quota) {
      const foot = document.createElement('div');
      foot.className = 'dk-foot muted small';
      foot.textContent = `Storage used: ${(u.used / 1048576).toFixed(1)} MB of about ${(u.quota / 1073741824).toFixed(1)} GB available. On iPhone, add this site to your Home Screen so Safari keeps it.`;
      el.appendChild(foot);
    }
  }

  async function decksHTML() {
    const list = decks();
    const add = `<button class="dk-deck dk-new" data-dk="new" title="Import a deck list from Archidekt, Moxfield or MTG Arena"><div class="dk-noimg">＋</div><span class="nm">New deck</span><span class="muted small">Paste a list</span></button>`;
    if (!list.length) return `<p class="muted">No saved decks yet. Press <b>New deck</b> and paste a list from Archidekt.</p><div class="dk-grid decks-grid">${add}</div>`;
    const tiles = await Promise.all(
      list.map(async (d, i) => {
        const c = cover(d);
        const src = c ? await cardSrc(c) : null;
        const n = d.cards.reduce((s, x) => s + (x.qty || 1), 0);
        return `<button class="dk-deck" data-open="${i}">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : `<div class="dk-noimg">${esc(c ? c.name : '?')}</div>`}
          <span class="nm"><span class="deck-sw" style="background:${esc(U.deckColor(d))}"></span>${esc(d.name)}</span><span class="muted small">${n} cards</span></button>`;
      }),
    );
    return `<div class="dk-grid decks-grid">${add}${tiles.join('')}</div>`;
  }

  async function deckHTML() {
    const d = state.deck;
    const groups = grouped(d.cards, state.sort);
    const sections = await Promise.all(
      groups.map(async ([label, cards]) => {
        const tiles = await Promise.all(
          cards.map(async (c) => {
            const dfc = !!(c.backImg || c.backArt);
            const showBack = dfc && flippedTiles.has(c.name);
            const src = showBack ? (c.backArt && (await srcFor(c.backArt))) || c.backImg : await cardSrc(c);
            const badges = [
              c.qty > 1 ? `<span class="b qty">×${c.qty}</span>` : '',
              c.art ? '<span class="b art" title="Custom art">✎</span>' : '',
              c.effects && c.effects.length ? `<span class="b fx" title="${c.effects.length} effect(s)">⚡</span>` : '',
              (d.cover || (cover(d) || {}).name) === c.name ? '<span class="b cov" title="Cover card">★</span>' : '',
              dfc ? `<span class="b flip ${showBack ? 'on' : ''}" data-flip="${esc(c.name)}" title="Show the ${showBack ? 'front' : 'back'} face">↻</span>` : '',
            ].join('');
            return `<button class="dk-card" data-card="${esc(c.name)}">${src ? `<img src="${esc(src)}" alt="${esc(c.name)}" loading="lazy">` : `<div class="dk-noimg">${esc(c.name)}</div>`}<span class="dk-badges">${badges}</span></button>`;
          }),
        );
        const n = cards.reduce((s, c) => s + (c.qty || 1), 0);
        return `<section class="dk-sec"><h3>${esc(label)} <span class="muted">(${n})</span></h3><div class="dk-grid">${tiles.join('')}</div></section>`;
      }),
    );
    const n = d.cards.reduce((s, c) => s + (c.qty || 1), 0);
    return `<div class="dk-bar"><button class="btn ghost" data-dk="back">‹ All decks</button>
        <label class="deck-sw big" title="Deck colour: shown next to the deck in Load deck. ${d.color ? 'Set by you' : 'Not set, so it uses your sleeve colour'}." style="background:${esc(U.deckColor(d))}"><input type="color" id="dk-color" value="${esc(U.deckColor(d))}"></label>
        ${d.color ? '<button class="btn tiny ghost" data-dk="uncolor" title="Go back to the sleeve colour">↺</button>' : ''}<h2>${esc(d.name)}</h2><span class="muted">${n} cards</span><span class="spacer"></span>
        <label class="small muted">Sort <select id="dk-sort">${[
          ['type', 'Card type'],
          ['name', 'Name (A–Z)'],
          ['color', 'Colour'],
          ['mv', 'Mana value'],
        ]
          .map(([k, l]) => `<option value="${k}" ${state.sort === k ? 'selected' : ''}>${l}</option>`)
          .join('')}</select></label>
        <button class="btn small" data-dk="sleeves">Sleeves…</button>
        <button class="btn small" data-dk="xml">MPCFill .xml…</button>
        <label class="btn small file-btn" title="Pick many pictures at once: each is matched to a card by its file name">Pictures…<input type="file" id="dk-pics" accept="image/*,.xml" multiple hidden></label>
        <button class="btn small" data-dk="rename">Rename</button><button class="btn small danger" data-dk="delete">Delete</button></div>
      <p class="muted small dk-hint">Click a card to change its printing, custom art or effects. Drop picture files or an MPCFill .xml anywhere here: cards are matched by name.</p>
      ${sections.join('')}
      <section class="dk-sec"><h3>Decklist</h3>
        <p class="muted small">Paste a new list from Archidekt to replace this deck. Lines with a set code (like "1x Sol Ring (c21) 263") set that printing; cards still in the deck keep their custom art and effects.</p>
        <textarea id="dk-list" class="dk-list">${esc(deckText(d))}</textarea>
        <div class="row gap"><button class="btn primary" data-dk="replace">Replace deck with this list</button><span id="dk-msg" class="muted small"></span></div></section>`;
  }

  async function collectionHTML() {
    const list = await L.listCollection();
    if (!list.length) return '<p class="muted">Nothing here yet. In a game, right-click (or hold) a card → <b>Add to my collection</b>. Its art and effects are used automatically when that card turns up in a new deck.</p>';
    const tiles = await Promise.all(
      list.map(async (it) => {
        const src = (it.art && (await srcFor(it.art))) || (it.tpl && it.tpl.img);
        return `<div class="dk-card static">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : `<div class="dk-noimg">${esc(it.name)}</div>`}
          <span class="dk-badges">${it.tpl && it.tpl.effects && it.tpl.effects.length ? '<span class="b fx">⚡</span>' : ''}</span>
          <button class="btn tiny dk-x" data-uncollect="${esc(it.name)}" title="Remove from collection">✕</button></div>`;
      }),
    );
    return `<p class="muted small">Saved from games. When you import a deck with one of these cards (and it isn't in any of your decks yet), its art and effects are applied.</p><div class="dk-grid">${tiles.join('')}</div>`;
  }

  async function artsHTML() {
    const arts = await L.listArts();
    const tiles = await Promise.all(arts.map(async (a) => `<div class="dk-card static" title="${esc(a.name || '')}"><img src="${esc(await srcFor(a))}" alt="" loading="lazy"><button class="btn tiny dk-x" data-delart="${a.id}" title="Delete this art">✕</button></div>`));
    return `<p class="muted small">Every picture you've uploaded or imported from MPCFill. Pick from these with "Custom art" on any card.</p>
      <div class="dk-grid"><label class="dk-card add file-btn">＋<input type="file" id="dk-addart" accept="image/*" multiple hidden></label>${tiles.join('')}</div>`;
  }

  /* ---------------------------------------------------------- events */

  async function onClick(e) {
    const fl = e.target.closest('[data-flip]');
    if (fl) {
      e.stopPropagation();
      if (flippedTiles.has(fl.dataset.flip)) flippedTiles.delete(fl.dataset.flip);
      else flippedTiles.add(fl.dataset.flip);
      return draw();
    }
    const b = e.target.closest('button, [data-open], [data-card]');
    if (!b) return;
    const d = state.deck;
    if (b.dataset.tab) {
      state.view = b.dataset.tab;
      state.deck = null;
      return draw();
    }
    if (b.dataset.open !== undefined) {
      state.deck = decks()[Number(b.dataset.open)];
      state.view = 'deck';
      return draw();
    }
    if (b.dataset.card !== undefined && d) return cardDialog(d, d.cards.find((c) => c.name === b.dataset.card));
    if (b.dataset.uncollect) {
      await L.removeCollection(b.dataset.uncollect);
      return draw();
    }
    if (b.dataset.delart) {
      if (!(await confirmBox('Delete art?', 'Delete this picture? Decks using it go back to their normal card image.', 'Delete', true))) return;
      await L.deleteArt(b.dataset.delart);
      for (const dk of decks()) {
        let ch = false;
        for (const c of dk.cards)
          for (const k of ['art', 'backArt'])
            if (c[k] && c[k].kind === 'local' && c[k].id === b.dataset.delart) {
              delete c[k];
              ch = true;
            }
        if (dk.sleeve && dk.sleeve.backArt && dk.sleeve.backArt.id === b.dataset.delart) {
          delete dk.sleeve.backArt;
          ch = true;
        }
        if (ch) saveDeck(dk);
      }
      return draw();
    }
    switch (b.dataset.dk) {
      case 'close':
        return close();
      case 'new':
        return newDeckDialog();
      case 'back':
        state.view = 'decks';
        state.deck = null;
        return draw();
      case 'export': {
        const data = await L.exportBackup(decks(), window.MTGNet.Store.get(U.FX_KEY) || {});
        return U.downloadJSON(data, `mtg-decks-${new Date().toISOString().slice(0, 10)}.json`);
      }
      case 'rename': {
        const n = await askText('Rename deck', d.name, '', 'New name');
        if (!n || n === d.name) return;
        const list = decks();
        const i = list.findIndex((x) => x.name === d.name);
        d.name = n;
        if (i >= 0) list[i] = d;
        U.saveDecks(list);
        return draw();
      }
      case 'delete': {
        if (!(await confirmBox('Delete deck?', `Delete "${esc(d.name)}" from your saved decks?`, 'Delete', true))) return;
        U.saveDecks(decks().filter((x) => x.name !== d.name));
        state.view = 'decks';
        state.deck = null;
        return draw();
      }
      case 'uncolor': {
        delete d.color;
        saveDeck(d);
        return draw();
      }
      case 'replace':
        return replaceList();
      case 'sleeves':
        return sleevesDialog(d);
      case 'xml':
        return xmlDialog();
      default:
    }
  }

  async function onChange(e) {
    if (e.target.id === 'dk-color' && state.deck) {
      state.deck.color = e.target.value;
      saveDeck(state.deck);
      return draw();
    }
    if (e.target.id === 'dk-sort') {
      state.sort = e.target.value;
      return draw();
    }
    if (e.target.id === 'dk-pics') {
      const files = [...e.target.files];
      e.target.value = '';
      return importFiles(files);
    }
    if (e.target.id === 'dk-addart') {
      const files = [...e.target.files];
      e.target.value = '';
      for (const f of files) {
        try {
          await L.addArt({ kind: 'local', name: f.name, data: await L.fileToData(f) });
        } catch (err) {
          toast(err.message, 'error');
        }
      }
      return draw();
    }
    if (e.target.id === 'dk-import') {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const res = await L.importBackup(JSON.parse(await f.text()));
        const list = decks();
        for (const dk of res.decks) {
          const i = list.findIndex((x) => x.name === dk.name);
          if (i >= 0) list[i] = dk;
          else list.push(dk);
        }
        U.saveDecks(list);
        const fx = { ...(window.MTGNet.Store.get(U.FX_KEY) || {}), ...res.effects };
        window.MTGNet.Store.set(U.FX_KEY, fx);
        if (window.MTGCloud) window.MTGCloud.changed();
        artCache.clear();
        toast(`Imported ${res.decks.length} deck(s), ${res.arts} art(s) and ${res.collection} collection card(s).`);
        return draw();
      } catch (err) {
        toast(`That file couldn't be imported (${err.message}).`, 'error');
      }
    }
  }

  /* --------------------------------------------------- card dialog */

  async function cardDialog(deck, c) {
    if (!c) return;
    const src = await cardSrc(c);
    const backSrc = (c.backArt && (await srcFor(c.backArt))) || c.backImg;
    dialog({
      title: c.name,
      wide: true,
      body: `<div class="dk-cd">
          <div class="dk-cd-img"><img id="cd-img" src="${esc(src || '')}" alt="">${backSrc ? `<img class="back-face" src="${esc(backSrc)}" alt="">` : ''}</div>
          <div class="dk-cd-side">
            <div class="sect-title">Printing</div>
            <div class="muted small">Now: ${esc((c.set || '?').toUpperCase())} ${esc(c.cn || '')}</div>
            <div class="row gap"><input id="cd-code" placeholder="set number, e.g. c21 263" style="flex:1"><button class="btn small" data-cd="code">Use</button></div>
            <button class="btn small" data-cd="prints">Show all printings</button>
            <div id="cd-prints" class="dk-prints"></div>
            <div class="sect-title">Custom art</div>
            <div class="row gap"><button class="btn small" data-cd="art">Custom art…</button>${c.art ? '<button class="btn small" data-cd="noart">Remove custom art</button>' : ''}</div>
            ${c.backImg || c.backName ? `<div class="row gap"><button class="btn small" data-cd="backart">Back face art…</button>${c.backArt ? '<button class="btn small" data-cd="nobackart">Remove</button>' : ''}</div>` : ''}
            <div class="sect-title">Effects</div>
            <div class="small">${c.effects && c.effects.length ? c.effects.map((e) => `• ${esc(window.MTGEngine.describeEffect(e))}`).join('<br>') : '<span class="muted">None</span>'}</div>
            <button class="btn small" data-cd="fx">Effects…</button>
            ${/\bLand\b/.test(c.typeLine || '') ? '' : `<div class="sect-title">Clicking it in games</div>
            <select id="cd-click"><option value="" ${c.clickTap ? '' : 'selected'}>Opens its menu, hold to tap</option><option value="tap" ${c.clickTap ? 'selected' : ''}>Taps it, right-click for the menu</option></select>`}
            <div class="sect-title">Deck</div>
            <button class="btn small" data-cd="cover">${(deck.cover || (cover(deck) || {}).name) === c.name ? '★ Cover card' : 'Set as cover'}</button>
          </div></div>`,
      buttons: [{ label: 'Close', value: null, primary: true }],
      onMount(root, closeDlg) {
        const done = () => {
          saveDeck(deck);
          closeDlg(null);
          draw();
        };
        const setPrinting = (t) => {
          for (const k of ['scryfallId', 'set', 'cn', 'img', 'backImg', 'scryfallUri']) c[k] = t[k];
          done();
          toast(`${c.name}: now ${String(t.set || '').toUpperCase()} ${t.cn || ''}`);
        };
        const ck = root.querySelector('#cd-click');
        if (ck)
          ck.addEventListener('change', () => {
            c.clickTap = ck.value === 'tap';
            saveDeck(deck);
          });
        root.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-cd], [data-print]');
          if (!b) return;
          if (b.dataset.print !== undefined) return setPrinting(root._prints[Number(b.dataset.print)]);
          const act = b.dataset.cd;
          try {
            if (act === 'code') {
              const m = /^\s*\(?([a-z0-9]{2,6})\)?[\s:/#-]+([\w★-]+)\s*$/i.exec(root.querySelector('#cd-code').value);
              if (!m) return toast('Type a set code and number, like "c21 263".', 'error');
              const t = await I.bySetNumber(m[1], m[2]);
              if (L.normName(t.name) !== L.normName(c.name)) return toast(`That's ${t.name}, not ${c.name}.`, 'error');
              setPrinting(t);
            }
            if (act === 'prints') {
              b.disabled = true;
              b.textContent = 'Loading printings…';
              const list = await I.printings(c.name);
              root._prints = list;
              root.querySelector('#cd-prints').innerHTML = list.length
                ? list.map((t, i) => `<button class="dk-print" data-print="${i}" title="${esc(t.setName)} (${esc(String(t.set).toUpperCase())} ${esc(t.cn)})"><img src="${esc(t.img)}" alt="" loading="lazy"><span>${esc(String(t.set).toUpperCase())} ${esc(t.cn)}</span></button>`).join('')
                : '<span class="muted small">No printings found.</span>';
              b.textContent = `${list.length} printings`;
            }
            if (act === 'art' || act === 'backart') {
              const ref = await artPicker(c.name);
              if (!ref) return;
              c[act === 'art' ? 'art' : 'backArt'] = ref;
              done();
            }
            if (act === 'noart') {
              delete c.art;
              done();
            }
            if (act === 'nobackart') {
              delete c.backArt;
              done();
            }
            if (act === 'fx') {
              closeDlg(null);
              U.effectsDialog(c, (list) => {
                c.effects = list;
                saveDeck(deck);
                draw();
              });
            }
            if (act === 'cover') {
              deck.cover = c.name;
              done();
            }
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      },
    });
  }

  /** Grid of your custom art + "+" to add. Resolves with an art ref or null. */
  /** Does this art belong to that card? (saved for it, or named like it) */
  const artIsFor = (a, name) => {
    const key = L.normName(name);
    const front = L.normName(String(name).split('//')[0]);
    const k = a.card ? L.normName(a.card) : L.nameFromFile(a.name);
    return k === key || k === front;
  };
  async function artPicker(forName) {
    const all = await L.listArts();
    const mine = forName ? all.filter((a) => artIsFor(a, forName)) : all;
    const tile = async (a) => `<button class="dk-card pick" data-pick="${a.id}" title="${esc(a.name || '')}"><img src="${esc(await srcFor(a))}" alt="" loading="lazy"></button>`;
    const tiles = await Promise.all(mine.map(tile));
    const { value } = await dialog({
      title: forName ? `Custom art: ${forName}` : 'Custom art',
      wide: true,
      body: `<div class="dk-grid picker" id="ap-grid"><label class="dk-card add file-btn" title="Upload pictures for this card">＋<input type="file" id="ap-file" accept="image/*" multiple hidden></label>${tiles.join('')}</div>
        ${forName ? `<p class="muted small" style="margin:6px 0 0">${mine.length ? `Art you've added for ${esc(forName)}.` : `No art for ${esc(forName)} yet: press ＋ to upload some.`} <button class="btn tiny" id="ap-all" type="button">Show all my art (${all.length})</button></p>` : ''}`,
      buttons: [{ label: 'Cancel', value: null }],
      onMount(root, closeDlg) {
        const allBtn = root.querySelector('#ap-all');
        if (allBtn)
          allBtn.addEventListener('click', async () => {
            const grid = root.querySelector('#ap-grid');
            const add = grid.querySelector('.add');
            grid.innerHTML = '';
            grid.appendChild(add);
            grid.insertAdjacentHTML('beforeend', (await Promise.all(all.map(tile))).join(''));
            allBtn.remove();
          });
        root.addEventListener('click', (e) => {
          const b = e.target.closest('[data-pick]');
          if (!b) return;
          const a = all.find((x) => x.id === b.dataset.pick);
          if (!a) return;
          closeDlg(a.kind === 'drive' ? { kind: 'drive', driveId: a.driveId } : { kind: 'local', id: a.id });
        });
        root.querySelector('#ap-file').addEventListener('change', async (e) => {
          const files = [...e.target.files];
          let last = null;
          for (const f of files) {
            try {
              last = await L.addArt({ kind: 'local', name: f.name, data: await L.fileToData(f), ...(forName ? { card: forName } : {}) });
            } catch (err) {
              toast(err.message, 'error');
            }
          }
          if (last) closeDlg({ kind: 'local', id: last.id });
        });
      },
    });
    return value || null;
  }

  /* ----------------------------------------------------- sleeves */

  async function sleevesDialog(deck) {
    const sl = { backColor: '#2b3a67', inner: '', ...(deck.sleeve || {}) };
    const cv = cover(deck);
    const faceSrc = cv ? await cardSrc(cv) : null;
    const preview = async () => {
      const back = sl.backArt ? `background:#111 url('${esc(await srcFor(sl.backArt))}') center/cover` : `background:${esc(sl.backColor || '#2b3a67')}`;
      // face up: the inner sleeve shows as a thin border round the card. Face down: just the sleeve's back.
      return `<div class="sl-prevs"><div class="sl-prev" title="Face up"><div class="sl-ring" style="background:${esc(sl.inner || 'transparent')}"></div>${faceSrc ? `<img class="sl-face" src="${esc(faceSrc)}" alt="">` : '<div class="sl-face"></div>'}</div>
        <div class="sl-prev" title="Face down"><div class="sl-back" style="${back}"></div></div></div>
        <div class="sl-cap muted small"><span>Face up</span><span>Back</span></div>`;
    };
    const { value } = await dialog({
      title: `Sleeves: ${deck.name}`,
      body: `<div class="row gap" style="align-items:flex-start"><div id="sl-prev">${await preview()}</div>
        <div class="form" style="flex:1">
          <div class="sect-title">Card back</div>
          <label class="row gap">Colour <input type="color" id="sl-back" value="${esc(sl.backColor || '#2b3a67')}"></label>
          <div class="row gap"><button class="btn small" data-sl="art">Use a picture…</button><button class="btn small" data-sl="noart" ${sl.backArt ? '' : 'hidden'}>Use the colour</button></div>
          <div class="sect-title">Inner sleeve</div>
          <label class="row gap">Colour <input type="color" id="sl-inner" value="${esc(sl.inner || '#d6a531')}"></label>
          <label class="row gap"><input type="checkbox" id="sl-noinner" ${sl.inner ? '' : 'checked'}> No inner sleeve border</label>
          <p class="muted small" style="margin:0">Everyone sees your sleeves. The border is sized like a standard 66×91 mm sleeve on a 63×88 mm card.</p>
        </div></div>`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', primary: true }],
      onMount(root) {
        const redraw = async () => (root.querySelector('#sl-prev').innerHTML = await preview());
        root.querySelector('#sl-back').addEventListener('input', (e) => {
          sl.backColor = e.target.value;
          if (!sl.backArt) redraw();
        });
        root.querySelector('#sl-inner').addEventListener('input', (e) => {
          sl.inner = e.target.value;
          root.querySelector('#sl-noinner').checked = false;
          redraw();
        });
        root.querySelector('#sl-noinner').addEventListener('change', (e) => {
          sl.inner = e.target.checked ? '' : root.querySelector('#sl-inner').value;
          redraw();
        });
        root.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-sl]');
          if (!b) return;
          if (b.dataset.sl === 'art') {
            const ref = await artPicker('');
            if (ref) {
              sl.backArt = ref;
              root.querySelector('[data-sl=noart]').hidden = false;
              redraw();
            }
          } else {
            delete sl.backArt;
            b.hidden = true;
            redraw();
          }
        });
      },
    });
    if (value !== 'ok') return;
    deck.sleeve = { backColor: sl.backColor, inner: sl.inner || '', ...(sl.backArt ? { backArt: sl.backArt } : {}) };
    saveDeck(deck);
    toast('Sleeves saved. They show the next time you load this deck (or use Update art in a game).');
  }

  /* --------------------------------------- MPCFill xml + picture files */

  function xmlDialog() {
    dialog({
      title: 'Art from MPCFill',
      wide: true,
      body: `<p class="muted small" style="margin:0">In MPCFill, export your project as <b>XML</b>, then paste it here or drop the .xml file on the deck page. Each card is matched to this deck by name; its art (and back face) is linked from Google Drive.</p>
        <textarea id="xml-text" placeholder="<order> … </order>" style="min-height:220px"></textarea>`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Apply art', value: 'ok', primary: true }],
    }).then(({ value, root }) => {
      if (value === 'ok') applyXml(root.querySelector('#xml-text').value);
    });
  }

  async function importFiles(files) {
    const xml = files.filter((f) => /\.xml$/i.test(f.name));
    const pics = files.filter((f) => /^image\//.test(f.type));
    for (const f of xml) await applyXml(await f.text());
    if (!pics.length) return;
    const d = state.deck;
    const byKey = new Map(d.cards.map((c) => [L.normName(c.name), c]));
    const matched = [];
    const unmatched = [];
    const seen = new Set();
    for (const f of pics) {
      try {
        const key = L.nameFromFile(f.name);
        const c = byKey.get(key) || [...byKey.entries()].find(([k]) => k.startsWith(`${key} `) || key.startsWith(`${k} `))?.[1];
        const art = await L.addArt({ kind: 'local', name: f.name, data: await L.fileToData(f), ...(c ? { card: c.name } : {}) });
        if (c && !seen.has(c.name)) {
          seen.add(c.name);
          c.art = { kind: 'local', id: art.id };
          matched.push(c.name);
        } else if (!c) unmatched.push(f.name);
      } catch (err) {
        unmatched.push(`${f.name} (${err.message})`);
      }
    }
    saveDeck(d);
    report(`Pictures: ${matched.length} card${matched.length === 1 ? '' : 's'} got new art.`, unmatched, 'These went into your custom art, but no card in this deck matched their file names:');
    draw();
  }

  async function applyXml(text) {
    const d = state.deck;
    let order;
    try {
      order = L.parseMpcXml(text);
    } catch (err) {
      return toast(err.message, 'error');
    }
    const byKey = new Map(d.cards.map((c) => [L.normName(c.name), c]));
    // also allow just the front half of double-faced names ("rise of sozin" for "The Rise of Sozin // Fire Lord Sozin")
    for (const c of d.cards) if (c.name.includes('//')) byKey.set(L.normName(c.name.split('//')[0]), c);
    const findCard = (x) => byKey.get(L.normName(x.query)) || byKey.get(L.nameFromFile(x.name));
    const slotCard = new Map();
    const done = new Set();
    const unmatched = [];
    let n = 0;
    for (const f of order.fronts) {
      const c = findCard(f);
      const art = await L.addArt({ kind: 'drive', name: f.name, driveId: f.driveId, ...(c ? { card: c.name } : {}) });
      if (!c) {
        unmatched.push(f.name || f.query);
        continue;
      }
      for (const sl of f.slots) slotCard.set(sl, c);
      if (done.has(c.name)) continue; // several arts for one card: use the first
      done.add(c.name);
      c.art = { kind: 'drive', driveId: art.driveId };
      n++;
    }
    let backs = 0;
    for (const bk of order.backs) {
      const c = bk.slots.map((sl) => slotCard.get(sl)).find(Boolean);
      await L.addArt({ kind: 'drive', name: bk.name, driveId: bk.driveId, ...(c ? { card: c.name } : {}) });
      if (c && (c.backImg || c.backName)) {
        c.backArt = { kind: 'drive', driveId: bk.driveId };
        backs++;
      }
    }
    saveDeck(d);
    artCache.clear();
    report(`MPCFill: ${n} card${n === 1 ? '' : 's'} got art${backs ? `, plus ${backs} back face${backs === 1 ? '' : 's'}` : ''}. All ${order.fronts.length + order.backs.length} arts were added to your custom art.`, unmatched, "These arts didn't match a card in this deck:");
    draw();
  }

  function report(title, missing, missingLabel) {
    if (!missing.length) return toast(title);
    dialog({
      title: 'Art imported',
      body: `<p style="margin:0">${esc(title)}</p><p class="muted small">${esc(missingLabel)}</p><div class="small">${missing.map(esc).join('<br>')}</div>`,
      buttons: [{ label: 'OK', value: null, primary: true }],
    });
  }

  /* ---------------------------------------------- replace decklist */

  /** Import a brand-new deck straight into your saved decks. */
  async function newDeckDialog() {
    const MAX = 20;
    if (decks().length >= MAX && !(await confirmBox('Deck limit', `You can keep ${MAX} decks. Importing another drops the one at the end of your list ("${esc(decks()[MAX - 1].name)}"). Export a backup first if you want to keep it.`, 'Import anyway', true))) return;
    await dialog({
      title: 'New deck',
      wide: true,
      body: `<p class="muted small" style="margin:0">On Archidekt open your deck → <b>Export</b> → choose the text format with set codes
          (lines like <code>1x Sol Ring (c21) 263</code>) → copy, and paste it below. Moxfield, MTG Arena or plain <code>1 Sol Ring</code> lines work too.
          Put commanders under a <code>Commander</code> heading, or keep Archidekt's <code>[Commander]</code> tag.</p>
        <label class="form">Deck name <input id="nd-name" placeholder="My deck" maxlength="80"></label>
        <textarea id="nd-text" class="dk-list" placeholder="Commander\n1x Atraxa, Praetors' Voice (2x2) 190\n\nDeck\n1x Sol Ring (c21) 263\n..."></textarea>
        <div id="nd-msg" class="muted small"></div>`,
      buttons: [{ label: 'Cancel', value: null }],
      onMount(root, closeDlg) {
        const go = document.createElement('button');
        go.className = 'btn primary';
        go.textContent = 'Import';
        root.querySelector('.mf').appendChild(go);
        const msg = root.querySelector('#nd-msg');
        setTimeout(() => root.querySelector('#nd-name').focus(), 50);
        go.addEventListener('click', async () => {
          const text = root.querySelector('#nd-text').value.trim();
          if (!text) return (msg.textContent = 'Paste a deck list first.');
          go.disabled = true;
          msg.textContent = 'Importing…';
          try {
            const res = await I.importDeck(text, (t) => (msg.textContent = t));
            if (!res.cards.length) throw new Error("Couldn't find any cards in that list.");
            let name = root.querySelector('#nd-name').value.trim() || (res.name && res.name !== 'Pasted deck' ? res.name : 'New deck');
            const taken = new Set(decks().map((d) => d.name));
            if (taken.has(name)) {
              let n = 2;
              while (taken.has(`${name} (${n})`)) n++;
              name = `${name} (${n})`;
            }
            const lib = window.MTGNet.Store.get(U.FX_KEY) || {};
            const cards = res.cards.map((c) => ((c.effects && c.effects.length) || !lib[c.name] ? c : { ...c, effects: lib[c.name] }));
            await applyCollection(cards, decks());
            const deck = { name, cards, savedAt: Date.now() };
            const list = decks();
            list.unshift(deck);
            if (!U.saveDecks(list)) throw new Error("Couldn't save: this browser's quick storage is full. Delete old games in the lobby.");
            closeDlg(null);
            toast(`Imported "${name}" (${res.total} cards).${res.missing.length ? ` Not found on Scryfall: ${res.missing.join(', ')}` : ''}`);
            state.deck = deck;
            state.view = 'deck';
            draw();
          } catch (err) {
            go.disabled = false;
            msg.textContent = '';
            toast(err.message, 'error');
          }
        });
      },
    });
  }

  async function replaceList() {
    const d = state.deck;
    const msg = $('#dk-msg');
    msg.textContent = 'Importing…';
    try {
      const text = $('#dk-list').value;
      const res = await I.importDeck(text, (t) => (msg.textContent = t));
      // which lines named an exact printing, e.g. "1x Sol Ring (c21) 263"
      const withPrinting = new Set();
      try {
        for (const e of I.parseText(text).entries) if (e.set) withPrinting.add(L.normName(e.name));
      } catch {
        /* ignore */
      }
      const old = new Map(d.cards.map((c) => [c.name, c]));
      let reprinted = 0;
      const cards = res.cards.map((c) => {
        const o = old.get(c.name);
        if (!o) return c;
        // keep what you set up for cards still in the deck; a printing in the list wins over the old one
        const keep = { ...c };
        const listed = withPrinting.has(L.normName(c.name)) || withPrinting.has(L.normName(c.name.split('//')[0]));
        const fields = listed ? ['art', 'backArt', 'effects', 'clickTap'] : ['scryfallId', 'set', 'cn', 'img', 'backImg', 'scryfallUri', 'art', 'backArt', 'effects', 'clickTap'];
        for (const k of fields) if (o[k] !== undefined) keep[k] = o[k];
        if (listed && (o.set !== c.set || String(o.cn) !== String(c.cn))) reprinted++;
        return keep;
      });
      await applyCollection(cards, decks());
      d.cards = cards;
      saveDeck(d);
      msg.textContent = '';
      toast(`"${d.name}" now has ${res.total} cards${reprinted ? `, ${reprinted} with a new printing` : ''}.${res.missing.length ? ` Not found on Scryfall: ${res.missing.join(', ')}` : ''}`);
      draw();
    } catch (err) {
      msg.textContent = '';
      toast(err.message, 'error');
    }
  }

  /** Cards that aren't in any of your decks yet pick up art + effects saved in your collection. */
  async function applyCollection(cards, existingDecks) {
    const inDecks = new Set();
    for (const d of existingDecks || []) for (const c of d.cards || []) inDecks.add(c.name);
    for (const c of cards) {
      if (inDecks.has(c.name)) continue;
      let it = null;
      try {
        it = await L.getCollection(c.name);
      } catch {
        /* no database */
      }
      if (!it) continue;
      if (it.art && !c.art) c.art = it.art;
      if (it.tpl && it.tpl.effects && it.tpl.effects.length && !(c.effects && c.effects.length)) c.effects = it.tpl.effects;
    }
    return cards;
  }

  /** In a game: right-click → Add to my collection. */
  async function addToCollection(c) {
    try {
      let art = null;
      const img = c.flipped ? c.img : c.img;
      if (img && img.startsWith('data:')) art = { kind: 'local', id: (await L.addArt({ kind: 'local', name: `${c.name}.jpg`, data: img })).id };
      else if (img && img.includes('drive.google.com/thumbnail')) {
        const id = new URL(img).searchParams.get('id');
        art = { kind: 'drive', driveId: (await L.addArt({ kind: 'drive', name: c.name, driveId: id })).driveId };
      }
      const tpl = {};
      for (const k of ['name', 'scryfallId', 'set', 'cn', 'typeLine', 'pt', 'oracle', 'manaCost', 'cmc', 'colors', 'effects']) if (c[k] !== undefined) tpl[k] = c[k];
      if (!art && img && img.startsWith('https://cards.scryfall.io/')) tpl.img = img;
      await L.putCollection({ name: c.name, tpl, ...(art ? { art } : {}) });
      toast(`${c.name} added to your collection.`);
    } catch (err) {
      toast(`Couldn't save to your collection (${err.message}).`, 'error');
    }
  }

  /* ----------------------------------------- getting a deck into a game */

  /** Make sure every picture is loaded before the game needs it. */
  function preload(urls, onProgress) {
    let done = 0;
    const all = [...new Set(urls.filter((u) => /^https:/.test(u || '')))];
    if (!all.length) return Promise.resolve();
    const total = all.length;
    // Google Drive limits lots of pictures at once: fetch those two at a time, with a short pause
    const drive = all.filter((u) => u.includes('drive.google.com'));
    const other = all.filter((u) => !u.includes('drive.google.com'));
    const run = (list, lanes, gap) => {
      let i = 0;
      const next = () => {
        if (i >= list.length) return Promise.resolve();
        const u = list[i++];
        return load(u)
          .then(() => new Promise((r) => setTimeout(r, gap)))
          .then(next);
      };
      return Promise.all(Array.from({ length: Math.min(lanes, list.length) }, next));
    };
    const load = (u) =>
      new Promise((resolve) => {
        const img = new Image();
        const fin = () => {
          clearTimeout(t);
          done++;
          onProgress(done, total);
          resolve();
        };
        const t = setTimeout(fin, 15000);
        img.onload = fin;
        img.onerror = fin;
        img.src = u;
      });
    return Promise.all([run(other, 8, 0), run(drive, 2, 150)]);
  }
  /** Re-encode a picture smaller if it's too big to send. */
  async function forSending(data) {
    if (data.length < 300000) return data;
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = data;
    });
    const cv = document.createElement('canvas');
    cv.width = 336;
    cv.height = 468;
    cv.getContext('2d').drawImage(img, 0, 0, 336, 468);
    return cv.toDataURL('image/jpeg', 0.78);
  }

  /** Turn a saved deck into what the game needs: art links / pictures, sleeves, all pictures pre-loaded. */
  async function forGame(deck) {
    const uploads = {};
    const refFor = async (art) => {
      if (!art) return null;
      if (art.kind === 'drive') return L.driveUrl(art.driveId);
      const a = await L.getArt(art.id);
      if (!a) return null;
      uploads[art.id] = await forSending(a.data);
      return `local:${art.id}`;
    };
    const cards = [];
    for (const c of deck.cards || []) {
      const out = { ...c };
      delete out.art;
      delete out.backArt;
      try {
        const f = await refFor(c.art);
        if (f) out.img = f;
        const bk = await refFor(c.backArt);
        if (bk) out.backImg = bk;
      } catch {
        /* keep the normal image */
      }
      cards.push(out);
    }
    let sleeve = null;
    if (deck.sleeve) {
      sleeve = { inner: deck.sleeve.inner || '', back: deck.sleeve.backColor || '' };
      try {
        const b = await refFor(deck.sleeve.backArt);
        if (b) sleeve.back = b;
      } catch {
        /* colour only */
      }
    }
    const urls = [];
    for (const c of cards) urls.push(c.img, c.backImg);
    if (sleeve && /^https:/.test(sleeve.back)) urls.push(sleeve.back);
    const total = new Set(urls.filter((u) => /^https:/.test(u || ''))).size;
    if (total) {
      const box = document.createElement('div');
      box.className = 'preload';
      box.innerHTML = `<div class="pl-card"><b>Getting your card art ready…</b><div class="pl-bar"><div></div></div><span class="muted small">0 / ${total}</span></div>`;
      document.body.appendChild(box);
      try {
        await preload(urls, (d, t) => {
          box.querySelector('.pl-bar div').style.width = `${Math.round((d / t) * 100)}%`;
          box.querySelector('span').textContent = `${d} / ${t}`;
        });
      } finally {
        box.remove();
      }
    }
    return { name: deck.name, cards, sleeve, uploads };
  }

  /** Save a copy of another player's loaded deck (everything: list, printings, art, effects, sleeves). */
  async function copyDeckOf(pid) {
    const p = U.S && U.S.players.find((x) => x.id === pid);
    const r = await U.act({ type: 'copyDeck', playerId: pid });
    const dc = r && r.private && r.private.deckCopy;
    if (!dc) return;
    try {
      const artFor = async (u, name) => {
        if (!u) return null;
        if (u.startsWith('upl:') && dc.images[u]) return { kind: 'local', id: (await L.addArt({ kind: 'local', name: `${name}.jpg`, data: dc.images[u], card: name })).id };
        const m = /drive\.google\.com\/thumbnail\?id=([\w-]+)/.exec(u) || /googleusercontent\.com\/d\/([\w-]+)/.exec(u);
        if (m) return { kind: 'drive', driveId: (await L.addArt({ kind: 'drive', name, driveId: m[1], card: name })).driveId };
        return null;
      };
      const cards = [];
      for (const t of dc.cards) {
        const c = { ...t };
        const front = await artFor(t.img, t.name);
        if (front) {
          c.art = front;
          c.img = t.scryfallId ? I.imageFromId(t.scryfallId) : null;
        }
        const back = await artFor(t.backImg, t.backName || t.name);
        if (back) {
          c.backArt = back;
          c.backImg = t.scryfallId ? I.imageFromId(t.scryfallId, 'back') : null;
        }
        cards.push(c);
      }
      let sleeve = null;
      if (dc.sleeve) {
        sleeve = { backColor: dc.sleeve.backColor || '#2b3a67', inner: dc.sleeve.inner || '' };
        const b = await artFor(dc.sleeve.backImg, `${dc.name} sleeve`);
        if (b) sleeve.backArt = b;
      }
      // a name that doesn't replace one of your decks
      const base = `${dc.owner || (p && p.name) || 'Their'}'s ${dc.name}`;
      const names = new Set(decks().map((d) => d.name));
      let name = base;
      for (let i = 2; names.has(name); i++) name = `${base} (${i})`;
      const list = decks();
      list.unshift({ name, cards, ...(sleeve ? { sleeve } : {}) });
      if (!U.saveDecks(list)) return toast("Couldn't save it: this browser's quick storage is full. Delete old games in the lobby.", 'error');
      toast(`Saved "${name}" to your decks (lobby → View decks).`);
    } catch (err) {
      toast(`Couldn't save that deck (${err.message}).`, 'error');
    }
  }

  window.MTGDecks = { open, close, forGame, applyCollection, addToCollection, copyDeckOf };
})();
