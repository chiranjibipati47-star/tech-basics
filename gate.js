/* Opens the locked lessons. lessons.bin is encrypted (AES-GCM) with a random key.
   lock.txt holds that key, encrypted with the password (PBKDF2). No password is stored. */
(function () {
  var view = document.getElementById('view'), S = window.crypto && crypto.subtle, ROUNDS = 600000;
  function bytes(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  function load(u, kind) { return fetch(u).then(function (r) { if (!r.ok) throw new Error('load'); return r[kind](); }); }
  /* The key can be kept in this browser. It is stored so that no script can read it out. */
  function db(mode, fn) {
    return new Promise(function (ok, no) {
      var q = indexedDB.open('techbasics-lock', 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('k'); }; q.onerror = no;
      q.onsuccess = function () { var t = q.result.transaction('k', mode), r = fn(t.objectStore('k')); t.oncomplete = function () { q.result.close(); ok(r.result); }; t.onerror = no; };
    });
  }
  function unwrap(pass, lock) {
    var b = bytes(lock.trim().replace(/^TB1\./, ''));
    return S.importKey('raw', new TextEncoder().encode(pass.normalize('NFC').trim().replace(/\s+/g, ' ')), 'PBKDF2', false, ['deriveKey'])
      .then(function (k) { return S.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b.slice(0, 16), iterations: ROUNDS }, k, { name: 'AES-GCM', length: 256 }, false, ['decrypt']); })
      .then(function (k) { return S.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28) }, k, b.slice(28)); })
      .then(function (raw) { return S.importKey('raw', raw, 'AES-GCM', false, ['decrypt']); });
  }
  function open(key) {
    return load('lessons.bin', 'arrayBuffer').then(function (buf) { return S.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12)); }).then(function (raw) {
      var n = new DataView(raw).getUint32(0), dec = new TextDecoder(), list = JSON.parse(dec.decode(new Uint8Array(raw, 4, n))), F = {}, url = {};
      list.forEach(function (f) { F[f[0]] = new Uint8Array(raw, 4 + n + f[1], f[2]); });
      window.TB = {
        json: function (u) { return JSON.parse(dec.decode(F['content/' + u + '.json'])); },
        img: function (f) { return url[f] || (url[f] = URL.createObjectURL(new Blob([F['img/' + f]], { type: /png$/.test(f) ? 'image/png' : 'image/jpeg' }))); },
        lock: function () { function end() { location.hash = 'home'; location.reload(); } db('readwrite', function (s) { return s.delete('key'); }).then(end, end); }
      };
      document.body.classList.remove('locked');
      ['diagrams', 'extras', 'app'].forEach(function (j) { var s = document.createElement('script'); s.textContent = dec.decode(F['js/' + j + '.js']); document.body.appendChild(s); });
    });
  }
  function form() {
    view.innerHTML = '<div class="wrap"><div class="head"><h1>Tech Basics<span>Type your password</span></h1></div><section class="panel"><form id="gate"><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false"><label class="tick"><input type="checkbox" id="show"> Show what I type</label><label class="tick"><input type="checkbox" id="keep"> Keep it open on this device</label><p class="note">If you tick this, anyone who can use this device can open the app.</p><p><button class="btn" id="go">Open</button></p><p id="msg" role="alert"></p></form></section></div>';
    var pw = document.getElementById('pw'), go = document.getElementById('go'), msg = document.getElementById('msg');
    document.getElementById('show').onchange = function () { pw.type = this.checked ? 'text' : 'password'; };
    document.getElementById('gate').onsubmit = function (e) {
      e.preventDefault(); if (!pw.value.trim()) return pw.focus();
      var keep = document.getElementById('keep').checked; go.disabled = true; msg.textContent = 'Opening. This can take a few seconds.';
      load('lock.txt', 'text').then(function (l) { return unwrap(pw.value, l); }).then(function (k) {
        return open(k).then(function () { if (keep) db('readwrite', function (s) { return s.put(k, 'key'); }).catch(function () {}); });
      }).catch(function (x) {
        go.disabled = false; msg.textContent = x && x.name === 'OperationError' ? 'That password is not right. Check capital letters and spaces, then try again.' : 'The lessons could not be loaded. Check the internet and try again.';
      });
    };
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
  if (!S) { view.innerHTML = '<p class="head wrap">This browser is too old to open the locked lessons. Please update Chrome or Safari.</p>'; return; }
  db('readonly', function (s) { return s.get('key'); }).then(function (k) { if (k) return open(k).catch(form); form(); }, form);
})();
