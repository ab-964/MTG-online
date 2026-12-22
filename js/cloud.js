/* MTG Tabletop — log in to keep your decks on every device.
 *
 * Uses a free Firebase project (settings in js/cloud-config.js) through its plain web API:
 *   - Firebase Authentication for username + password (the username is turned into a
 *     made-up email address behind the scenes; no emails are ever sent)
 *   - Realtime Database for the data, under users/<your id>/, readable only by you
 *
 * What syncs: saved decks (with printings, sleeves, colours, effects, art choices),
 * your custom art (uploaded pictures and Drive/MPCFill links), your collection and
 * your effects library. Merging: newest edit of each deck wins; deleting a deck on one
 * device deletes it everywhere.
 */
(function () {
  'use strict';

  const CFG = window.MTG_FIREBASE || null;
  const ACCOUNT_KEY = 'mtgtt.account';
  const DELETES_KEY = 'mtgtt.deckDeletes';
  const SYNCED_ARTS_KEY = 'mtgtt.cloudArts';
  const EMAIL_DOMAIN = 'users.mtg-online.app';
  // Forgot-password requests are emailed here (through formsubmit.co), with the steps to reset.
  const ADMIN_EMAIL = 'bluefiresoul964@gmail.com';
  const SITE_URL = 'https://ab-964.github.io/MTG-online/';
  const CONSOLE_USERS = 'https://console.firebase.google.com/project/mtg-online-f86f4/authentication/users';
  // data lives under accounts/<username> (dots become commas: Firebase keys can't hold dots),
  // so making an account again with the same username gets everything back
  const ukey = (u) => String(u).replace(/\./g, ',');

  const enabled = () => !!(CFG && CFG.apiKey && CFG.databaseURL);
  const Store = () => window.MTGNet.Store;
  const U = () => window.MTGUI;
  const L = () => window.MTGLibrary;

  let busy = null; // the sync in progress
  let again = false;
  let pushTimer = null;
  let lastSync = 0;
  const listeners = new Set();

  /* ------------------------------------------------------------ account */

  const account = () => Store().get(ACCOUNT_KEY) || null;
  const setAccount = (a) => (a ? Store().set(ACCOUNT_KEY, a) : Store().remove(ACCOUNT_KEY));

  function cleanUsername(u) {
    const n = String(u || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_.-]{1,23}$/.test(n)) throw new Error('Usernames are 2–24 letters or numbers (you can also use _ . -).');
    return n;
  }

  const AUTH_ERRORS = {
    EMAIL_EXISTS: 'That username is already taken. Try logging in instead, or pick another.',
    EMAIL_NOT_FOUND: 'Wrong username or password.',
    INVALID_PASSWORD: 'Wrong username or password.',
    INVALID_LOGIN_CREDENTIALS: 'Wrong username or password.',
    USER_DISABLED: 'This account has been switched off.',
    OPERATION_NOT_ALLOWED: 'Logins are switched off in Firebase (turn on Email/Password under Authentication → Sign-in method).',
    TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many tries. Wait a few minutes and try again.',
  };

  async function authCall(path, body) {
    let res;
    try {
      res = await fetch(`https://identitytoolkit.googleapis.com/v1/${path}?key=${encodeURIComponent(CFG.apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error("Couldn't reach the login service. Check your internet.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const code = ((data.error && data.error.message) || '').split(' ')[0].split(':')[0];
      if (code.startsWith('WEAK_PASSWORD')) throw new Error('Passwords need at least 6 characters.');
      if (/API key|API_KEY/i.test(code + (data.error && data.error.message))) throw new Error('The Firebase settings for this site look wrong (API key).');
      if (/referer|domain/i.test((data.error && data.error.message) || '')) throw new Error('This website address isn’t allowed yet: add it under Authentication → Settings → Authorized domains in Firebase.');
      throw new Error(AUTH_ERRORS[code] || `Login failed (${code || res.status}).`);
    }
    return data;
  }

  async function logIn(username, password, create) {
    if (!enabled()) throw new Error('Logins aren’t set up on this site yet.');
    const user = cleanUsername(username);
    if (!password || password.length < 6) throw new Error('Passwords need at least 6 characters.');
    const email = `${user}@${EMAIL_DOMAIN}`;
    const d = await authCall(create ? 'accounts:signUp' : 'accounts:signInWithPassword', { email, password, returnSecureToken: true });
    setAccount({ username: user, uid: d.localId, idToken: d.idToken, refreshToken: d.refreshToken, expiresAt: Date.now() + (Number(d.expiresIn) || 3600) * 1000 });
    emit();
    await sync({ first: true });
    return account();
  }

  /** New password for the logged-in account (asks for the current one, as Firebase wants a fresh login). */
  async function changePassword(current, next) {
    const a = account();
    if (!a) throw new Error('Log in first.');
    if (!next || next.length < 6) throw new Error('The new password needs at least 6 characters.');
    const email = `${a.username}@${EMAIL_DOMAIN}`;
    const s1 = await authCall('accounts:signInWithPassword', { email, password: current, returnSecureToken: true }).catch((err) => {
      throw new Error(/Wrong username/.test(err.message) ? 'Your current password is wrong.' : err.message);
    });
    const d = await authCall('accounts:update', { idToken: s1.idToken, password: next, returnSecureToken: true });
    setAccount({ ...a, idToken: d.idToken || s1.idToken, refreshToken: d.refreshToken || s1.refreshToken, expiresAt: Date.now() + (Number(d.expiresIn) || 3600) * 1000 });
  }

  /** Forgot password: email the admin the username, a one-time code and the steps to reset it. */
  async function requestReset(username) {
    const user = cleanUsername(username);
    const last = Store().get('mtgtt.resetAsked') || {};
    if (last[user] && Date.now() - last[user].at < 10 * 60 * 1000) return last[user].code; // don't email twice in 10 minutes
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const pick = () => abc[Math.floor(Math.random() * abc.length)];
    const code = `${pick()}${pick()}${pick()}-${pick()}${pick()}${pick()}`;
    const when = new Date().toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' });
    const steps = [
      `"${user}" has asked to reset their MTG Online password (${when}).`,
      '',
      `One-time code: ${code}`,
      '',
      'HOW TO RESET IT',
      `1. Check it's really them: ask the player to tell you their code. It is shown on their screen. If it doesn't match ${code}, or you didn't expect this, ignore this email and nothing changes.`,
      `2. Open the Firebase users page: ${CONSOLE_USERS}`,
      `   (or console.firebase.google.com → mtg-online → Security/Build → Authentication → Users)`,
      `3. Find ${user}@${EMAIL_DOMAIN} in the list (use the search box if there are lots).`,
      '4. Click the ⋮ at the end of that row → Delete account → Delete.',
      `5. Tell the player: open ${SITE_URL}, type the SAME username (${user}) and a NEW password, and press "Create account" (not "Log in").`,
      '',
      'Their decks, art, collection and effects are kept and come straight back when they make the account again. Only the password is wiped.',
      '',
      'This code works once: if they ask again, a new email comes with a new code.',
    ].join('\n');
    const subject = `MTG Online: password reset for ${user} (code ${code})`;
    // a plain form post (no JSON) so the browser doesn't need an extra permission check first
    const form = new FormData();
    form.append('_subject', subject);
    form.append('_template', 'box');
    form.append('_captcha', 'false');
    form.append('Username', user);
    form.append('One-time code', code);
    form.append('Instructions', steps);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    let res;
    let d = {};
    try {
      res = await fetch(`https://formsubmit.co/ajax/${ADMIN_EMAIL}`, { method: 'POST', headers: { Accept: 'application/json' }, body: form, signal: ctl.signal });
      d = await res.json().catch(() => ({}));
    } catch (err) {
      const e = new Error(err && err.name === 'AbortError' ? 'The email service didn’t answer in time.' : "Couldn't reach the email service.");
      e.mail = { code, subject, steps };
      throw e;
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok || String(d.success) === 'false') {
      const e = new Error(/activat/i.test(d.message || '') ? 'The admin needs to activate the email service first: they’ve been sent an activation email (check spam). Try again once it’s activated.' : `Couldn't email the admin${d.message ? `: ${d.message}` : ''}.`);
      e.mail = { code, subject, steps };
      throw e;
    }
    last[user] = { code, at: Date.now() };
    Store().set('mtgtt.resetAsked', last);
    return code;
  }

  function logOut() {
    setAccount(null);
    Store().remove(SYNCED_ARTS_KEY);
    lastSync = 0;
    emit();
  }

  /** A fresh sign-in token (they last an hour). */
  async function token() {
    const a = account();
    if (!a) throw new Error('Not logged in.');
    if (a.idToken && a.expiresAt - Date.now() > 120000) return a.idToken;
    let res;
    try {
      res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(CFG.apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(a.refreshToken)}`,
      });
    } catch {
      throw new Error("Couldn't reach the login service. Check your internet.");
    }
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      logOut();
      throw new Error('You were logged out. Log in again to keep syncing.');
    }
    const next = { ...a, idToken: d.id_token, refreshToken: d.refresh_token || a.refreshToken, expiresAt: Date.now() + (Number(d.expires_in) || 3600) * 1000 };
    setAccount(next);
    return next.idToken;
  }

  /* ------------------------------------------------------------ database */

  /** Where this account's data lives: accounts/<username>, or the old users/<id> if the rules aren't updated yet. */
  const basePath = (a) => (a.legacy ? `users/${a.uid}` : `accounts/${ukey(a.username)}`);
  async function db(method, path, body, opts = {}) {
    const a = account();
    const full = opts.raw ? path : `${basePath(a)}/${path}`;
    const url = `${CFG.databaseURL.replace(/\/+$/, '')}/${full}.json?auth=${encodeURIComponent(await token())}${opts.shallow ? '&shallow=true' : ''}`;
    let res;
    try {
      res = await fetch(url, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      throw new Error("Couldn't reach your account. Check your internet.");
    }
    if (res.status === 401 || res.status === 403) {
      const e = new Error('Firebase refused access. Check the database Rules (see the setup steps).');
      e.denied = true;
      throw e;
    }
    if (!res.ok) throw new Error(`Sync failed (${res.status}).`);
    return res.json();
  }

  // Firebase keys can't contain . # $ [ ] /
  const keyOf = (name) => encodeURIComponent(String(name)).replace(/\./g, '%2E');
  const nameOf = (key) => decodeURIComponent(key);

  /* ------------------------------------------------------------ sync */

  /** Called by saveDecks: note which decks changed or were deleted, then sync soon. */
  function noteDecks(prev, next) {
    const now = Date.now();
    const before = new Map((prev || []).map((d) => [d.name, d]));
    const names = new Set(next.map((d) => d.name));
    for (const d of next) {
      const old = before.get(d.name);
      if (!old) {
        if (!d.updatedAt) d.updatedAt = now;
        continue;
      }
      const strip = (x) => JSON.stringify({ ...x, updatedAt: 0 });
      if (strip(old) !== strip(d)) d.updatedAt = now;
      else if (!d.updatedAt) d.updatedAt = old.updatedAt || d.savedAt || now;
    }
    const dels = Store().get(DELETES_KEY) || {};
    let changed = false;
    for (const name of before.keys())
      if (!names.has(name)) {
        dels[name] = now;
        changed = true;
      }
    for (const name of names)
      if (dels[name] && before.has(name) === false) {
        delete dels[name]; // made again on purpose
        changed = true;
      }
    if (changed) Store().set(DELETES_KEY, dels);
    schedulePush();
  }

  function schedulePush() {
    if (!enabled() || !account() || busy) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => sync().catch(() => {}), 2500);
  }

  async function sync(opts = {}) {
    if (!enabled() || !account()) return null;
    if (busy) {
      again = true;
      return busy;
    }
    busy = (async () => {
      setStatus({ state: 'syncing' });
      try {
        const r = await doSync(opts);
        lastSync = Date.now();
        setStatus({ state: 'ok', at: lastSync, ...r });
        return r;
      } catch (err) {
        setStatus({ state: 'error', error: err.message });
        throw err;
      } finally {
        busy = null;
        if (again) {
          again = false;
          setTimeout(() => sync().catch(() => {}), 200);
        }
      }
    })();
    return busy;
  }

  /** Make sure accounts/<username> is ready, moving data over from the old users/<id> spot once. */
  async function ensureHome() {
    const a = account();
    const home = `accounts/${ukey(a.username)}`;
    let profile;
    try {
      profile = await db('GET', `${home}/profile`, undefined, { raw: true });
    } catch (err) {
      if (!err.denied) throw err;
      // the new Rules aren't published yet: keep using the old spot
      if (!a.legacy) setAccount({ ...a, legacy: true });
      return { legacy: true };
    }
    if (a.legacy) setAccount({ ...a, legacy: false });
    if (profile) return {};
    let old = null;
    try {
      old = await db('GET', `users/${a.uid}`, undefined, { raw: true });
    } catch {
      /* nothing there, or not allowed */
    }
    const body = { ...(old || {}), profile: { username: a.username, created: Date.now(), ...(old ? { movedFrom: a.uid } : {}) } };
    await db('PUT', home, body, { raw: true });
    return { moved: !!old };
  }

  async function doSync({ first } = {}) {
    const out = { decksIn: 0, decksOut: 0, artsIn: 0, artsOut: 0 };
    const home = await ensureHome();
    if (home.legacy) out.legacy = true;

    /* decks: newest edit wins, deletions win over older edits */
    const [cloudDecks, cloudDels] = await Promise.all([db('GET', 'decks'), db('GET', 'deletes')]);
    const remote = new Map(Object.entries(cloudDecks || {}).map(([k, d]) => [nameOf(k), d]));
    const rDels = {};
    for (const [k, t] of Object.entries(cloudDels || {})) rDels[nameOf(k)] = t;
    const lDels = Store().get(DELETES_KEY) || {};
    const dels = { ...rDels };
    for (const [n, t] of Object.entries(lDels)) dels[n] = Math.max(dels[n] || 0, t);

    const local = U().savedDecks();
    const lmap = new Map(local.map((d) => [d.name, d]));
    const names = new Set([...lmap.keys(), ...remote.keys()]);
    const merged = [];
    const push = {};
    for (const name of names) {
      const l = lmap.get(name);
      const r = remote.get(name);
      const lt = l ? l.updatedAt || l.savedAt || 0 : -1;
      const rt = r ? r.updatedAt || r.savedAt || 0 : -1;
      const winner = lt >= rt ? l : r;
      const wt = Math.max(lt, rt);
      if (dels[name] && dels[name] >= wt) {
        if (r) push[keyOf(name)] = null; // remove from the account
        continue;
      }
      if (dels[name]) delete dels[name]; // edited after it was deleted: keep it
      merged.push(winner);
      if (winner === r && (!l || lt < rt)) out.decksIn++;
      if (winner === l && (!r || lt > rt)) {
        push[keyOf(name)] = l;
        out.decksOut++;
      }
    }
    // same order as before, newer-from-the-account ones first
    merged.sort((a, b) => {
      const ia = local.findIndex((d) => d.name === a.name);
      const ib = local.findIndex((d) => d.name === b.name);
      if (ia === -1 && ib === -1) return (b.updatedAt || 0) - (a.updatedAt || 0);
      if (ia === -1) return -1;
      if (ib === -1) return 1;
      return ia - ib;
    });
    if (out.decksIn || merged.length !== local.length) U().saveDecks(merged, { fromCloud: true });
    if (merged.length > 20) out.overLimit = merged.length;
    if (Object.keys(push).length) await db('PATCH', 'decks', push);
    const delPatch = {};
    for (const [n, t] of Object.entries(dels)) if (rDels[n] !== t) delPatch[keyOf(n)] = t;
    for (const n of Object.keys(rDels)) if (!dels[n]) delPatch[keyOf(n)] = null;
    if (Object.keys(delPatch).length) await db('PATCH', 'deletes', delPatch);
    Store().set(DELETES_KEY, dels);

    /* effects library: everything from both (this device wins a clash) */
    const fxKey = U().FX_KEY;
    const lfx = Store().get(fxKey) || {};
    const rfx = (await db('GET', 'fx')) || {};
    const rfxMap = {};
    for (const [k, v] of Object.entries(rfx)) rfxMap[nameOf(k)] = v;
    const fx = { ...rfxMap, ...lfx };
    if (Object.keys(fx).length !== Object.keys(lfx).length) Store().set(fxKey, fx);
    const fxPatch = {};
    for (const [n, v] of Object.entries(lfx)) if (JSON.stringify(rfxMap[n]) !== JSON.stringify(v)) fxPatch[keyOf(n)] = v;
    if (Object.keys(fxPatch).length) await db('PATCH', 'fx', fxPatch);

    if (!L()) return out;

    /* custom art: upload what the account lacks, download what this device lacks */
    const [arts, index] = await Promise.all([L().listArts(), db('GET', 'artIndex')]);
    const rIndex = index || {};
    const have = new Set(arts.map((a) => a.id));
    const up = arts.filter((a) => !rIndex[a.id]);
    const down = Object.keys(rIndex).filter((id) => !have.has(id));
    if (up.length + down.length > 8) U().toast(`Syncing ${up.length + down.length} pictures with your account…`);
    for (const a of up) {
      await db('PUT', `arts/${a.id}`, a);
      await db('PUT', `artIndex/${a.id}`, { added: a.added || Date.now(), kind: a.kind, name: a.name || '', card: a.card || '' });
      out.artsOut++;
    }
    for (const id of down) {
      const a = await db('GET', `arts/${id}`);
      if (a && a.id) {
        await L().putArtRaw(a);
        out.artsIn++;
      }
    }
    Store().set(SYNCED_ARTS_KEY, Date.now());

    /* collection: union, newest save of each card wins */
    const [col, rcol] = await Promise.all([L().listCollection(), db('GET', 'collection')]);
    const rc = {};
    for (const [k, v] of Object.entries(rcol || {})) rc[nameOf(k)] = v;
    const colPatch = {};
    for (const c of col) {
      const r = rc[c.name];
      if (!r || (c.savedAt || 0) > (r.savedAt || 0)) colPatch[keyOf(c.name)] = c;
    }
    const lc = new Map(col.map((c) => [c.name, c]));
    for (const [n, r] of Object.entries(rc)) {
      const l = lc.get(n);
      if (!l || (r.savedAt || 0) > (l.savedAt || 0)) await L().putCollection({ ...r, name: n });
    }
    if (Object.keys(colPatch).length) await db('PATCH', 'collection', colPatch);

    if (first && out.decksIn) U().toast(`Loaded ${out.decksIn} deck${out.decksIn === 1 ? '' : 's'} from your account.`);
    return out;
  }

  /* ------------------------------------------------------------ status + UI */

  let status = { state: 'idle' };
  function setStatus(s) {
    status = s;
    emit();
  }
  function emit() {
    for (const fn of listeners) fn(status, account());
    renderPanel();
  }

  function relTime(t) {
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 45) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    return new Date(t).toLocaleString();
  }

  function renderPanel() {
    const box = document.getElementById('account-box');
    if (!box) return;
    const esc = U().esc;
    const panel = document.getElementById('account-panel');
    if (panel) panel.hidden = !enabled(); // no Firebase settings yet: hide the account box
    if (!enabled()) return;
    const a = account();
    if (!a) {
      if (box.dataset.mode === 'out') return; // keep what's typed
      box.dataset.mode = 'out';
      box.innerHTML = `<form id="acct-form" class="form acct-form" autocomplete="on">
          <label>Username <input name="user" maxlength="24" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
          <label>Password <input name="pass" type="password" minlength="6" autocomplete="current-password" required></label>
          <div class="row gap"><button class="btn primary" type="submit" data-acct="login">Log in</button>
          <button class="btn" type="submit" data-acct="create">Create account</button></div>
          <div class="muted small" id="acct-msg">Log in to get your decks on any device.</div>
          <button class="linkbtn small" type="button" data-acct="forgot">Forgot password?</button>
        </form>`;
      return;
    }
    box.dataset.mode = 'in';
    const st =
      status.state === 'syncing'
        ? 'Syncing…'
        : status.state === 'error'
          ? `<span class="bad">⚠ ${esc(status.error)}</span>`
          : lastSync
            ? `Synced ${relTime(lastSync)}${status.overLimit ? ` · ${status.overLimit} decks in your account; this device keeps the newest 20` : ''}`
            : 'Not synced yet';
    box.innerHTML = `<div class="acct-in"><div><b>Logged in as ${esc(a.username)}</b><div class="muted small">${st}</div></div>
      <button class="btn" data-acct="sync" ${status.state === 'syncing' ? 'disabled' : ''}>Sync now</button>
      <button class="btn ghost" data-acct="password">Change password</button>
      <button class="btn ghost" data-acct="logout">Log out</button></div>
      ${status.legacy ? '<p class="small bad" style="margin:6px 0 0">Firebase still has the old Rules, so a password reset would lose this account’s decks. Publish the new Rules to fix it.</p>' : ''}`;
  }

  function setupPanel() {
    const box = document.getElementById('account-box');
    if (!box) return;
    let which = 'login';
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-acct]');
      if (!b) return;
      which = b.dataset.acct;
      if (which === 'sync') sync().catch((err) => U().toast(err.message, 'error'));
      if (which === 'password') passwordDialog();
      if (which === 'forgot') forgotDialog(box.querySelector('input[name=user]') && box.querySelector('input[name=user]').value);
      if (which === 'logout') {
        logOut();
        U().toast('Logged out. Your decks stay on this device.');
      }
    });
    box.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target.elements;
      const msg = box.querySelector('#acct-msg');
      const btns = box.querySelectorAll('button');
      btns.forEach((x) => (x.disabled = true));
      msg.textContent = which === 'create' ? 'Creating your account…' : 'Logging in…';
      try {
        await logIn(f.user.value, f.pass.value, which === 'create');
        U().toast(which === 'create' ? 'Account made. Your decks now save to it.' : `Welcome back, ${account().username}!`);
      } catch (err) {
        if (!account()) {
          btns.forEach((x) => (x.disabled = false));
          msg.innerHTML = `<span class="bad">${U().esc(err.message)}</span>`;
        } else U().toast(err.message, 'error');
      }
    });
    renderPanel();
    setInterval(() => account() && status.state === 'ok' && renderPanel(), 30000);
  }

  async function passwordDialog() {
    const esc = U().esc;
    await U().dialog({
      title: 'Change password',
      body: `<form class="form" id="pw-form">
          <label>Current password <input type="password" name="cur" autocomplete="current-password" required></label>
          <label>New password <input type="password" name="next" minlength="6" autocomplete="new-password" required></label>
          <label>New password again <input type="password" name="again" minlength="6" autocomplete="new-password" required></label>
          <div class="muted small" id="pw-msg">At least 6 characters. Your other devices stay logged in.</div>
        </form>`,
      buttons: [{ label: 'Cancel', value: null }],
      onMount(root, close) {
        const go = document.createElement('button');
        go.className = 'btn primary';
        go.textContent = 'Change password';
        root.querySelector('.mf').appendChild(go);
        const form = root.querySelector('#pw-form');
        const msg = root.querySelector('#pw-msg');
        const run = async (e) => {
          if (e) e.preventDefault();
          const f = form.elements;
          if (f.next.value !== f.again.value) return (msg.innerHTML = '<span class="bad">The new passwords don’t match.</span>');
          go.disabled = true;
          msg.textContent = 'Changing…';
          try {
            await changePassword(f.cur.value, f.next.value);
            close(true);
            U().toast('Password changed. Use the new one next time you log in.');
          } catch (err) {
            go.disabled = false;
            msg.innerHTML = `<span class="bad">${esc(err.message)}</span>`;
          }
        };
        go.addEventListener('click', run);
        form.addEventListener('submit', run);
        setTimeout(() => form.elements.cur.focus(), 50);
      },
    });
  }

  async function forgotDialog(prefill) {
    const esc = U().esc;
    await U().dialog({
      title: 'Forgot password',
      body: `<form class="form" id="fp-form">
          <p class="muted small" style="margin:0">The admin gets an email with a one-time code and the steps to reset your password. You keep all your decks.</p>
          <label>Your username <input name="user" maxlength="24" autocapitalize="none" spellcheck="false" value="${esc(prefill || '')}" required></label>
          <div class="small" id="fp-msg"></div>
        </form>`,
      buttons: [{ label: 'Close', value: null }],
      onMount(root, close) {
        const go = document.createElement('button');
        go.className = 'btn primary';
        go.textContent = 'Email the admin';
        root.querySelector('.mf').appendChild(go);
        const form = root.querySelector('#fp-form');
        const msg = root.querySelector('#fp-msg');
        const run = async (e) => {
          if (e) e.preventDefault();
          go.disabled = true;
          msg.textContent = 'Sending…';
          try {
            const code = await requestReset(form.elements.user.value);
            go.remove();
            msg.innerHTML = `<b>The admin has been emailed with a one-time code.</b><br>
              Your code is <b class="fp-code">${esc(code)}</b>. Tell it to the admin so they know the request is really from you.
              Once they say it's done, come back and press <b>Create account</b> with the same username and a new password. Your decks will still be there.`;
          } catch (err) {
            go.disabled = false;
            go.textContent = 'Try again';
            // backup: send the same email from the player's own email app
            const m = err.mail;
            const href = m ? `mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.steps)}` : '';
            msg.innerHTML = `<span class="bad">${esc(err.message)}</span>${
              m ? `<br><a class="btn small" style="margin-top:6px;display:inline-block" href="${esc(href)}">Send it from my email app instead</a>
                  <div class="muted small" style="margin-top:4px">Your code is <b class="fp-code">${esc(m.code)}</b>.</div>` : ''
            }`;
          }
        };
        go.addEventListener('click', run);
        form.addEventListener('submit', run);
      },
    });
  }

  /** In the lobby: catch up with the account (at most every 20 s). */
  function onLobby() {
    renderPanel();
    if (account() && Date.now() - lastSync > 20000) sync().catch(() => {});
  }

  window.MTGCloud = { changePassword, requestReset, changed: () => schedulePush(), enabled, account, logIn, logOut, sync, noteDecks, onLobby, setupPanel, onChange: (fn) => listeners.add(fn), get status() { return status; } };
  document.addEventListener('DOMContentLoaded', setupPanel);
  if (document.readyState !== 'loading') setupPanel();
})();
