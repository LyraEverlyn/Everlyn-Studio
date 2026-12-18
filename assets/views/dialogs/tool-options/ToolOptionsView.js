/**
 * <summary>
 * [Tool options] Nút tài khoản ở góc dưới thanh activity (trên Themes, Settings, Get started) + hộp "Tool options":
 * - Nút tài khoản: chưa đăng nhập = icon người; đã đăng nhập = ảnh Google. Bấm → menu: Sign in with Google | tên, Tool options…, Sign out.
 * - Hộp Tool options (Tools › Tool options… hoặc menu tài khoản):
 *   chưa đăng nhập = lời giải thích + nút Sign in with Google;
 *   đã đăng nhập = thẻ tài khoản (ảnh, tên, email, role), mục "Installed" (Remove), nút "Load tool list" → thẻ từng công cụ có quyền
 *   (Download / Installed / Update). Admin có thêm "Publish a tool…", Unpublish và mục "Users": tìm tài khoản, đổi role
 *   (Member / Tester / Admin; không đổi được role của chính mình) (ToolHubService.js).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var t = S.i18n.t, esc = S.ui.esc;
  var state = { list: null, admin: false, loading: false, busy: {}, users: null, uq: '', uLoading: false };

  //#region [Account button]
  function avatar(u, cls){
    if (u && u.avtUrl) return '<img class="' + cls + '" src="' + esc(u.avtUrl) + '" alt="" referrerpolicy="no-referrer">';
    if (u) return '<span class="' + cls + ' acc-ini">' + esc((u.name || u.email || '?').trim().charAt(0).toUpperCase()) + '</span>';
    return '<i class="fa-regular fa-circle-user"></i>';
  }
  function paintButton(){
    var b = document.querySelector('.ac-account');
    if (!b) return;
    var u = S.auth.user();
    b.innerHTML = avatar(u, 'acc-avt');
    b.title = u ? t('Account: {0} ({1})', u.name, u.email) : t('Sign in with Google (optional)');
    b.classList.toggle('signed', !!u);
  }
  function accountMenu(btn){
    var r = btn.getBoundingClientRect(), u = S.auth.user();
    var items = u ? [
      { label: u.name + ' · ' + roleName(u.role), icon: 'fa-regular fa-user', run: openOptions },
      '-',
      { label: 'Tool options…', icon: 'fa-solid fa-toolbox', run: openOptions },
      { label: 'Sign out', icon: 'fa-solid fa-arrow-right-from-bracket', danger: true, run: function(){ S.auth.signOut(); } }
    ] : [
      { label: 'Sign in with Google', icon: 'fa-brands fa-google', run: S.auth.signIn },
      { label: 'Tool options…', icon: 'fa-solid fa-toolbox', run: openOptions }
    ];
    S.ui.menu(r.right + 6, r.top, items);
    // menu mở cạnh nút, đáy menu ngang đáy nút
    var m = document.getElementById('menu'), h = m.getBoundingClientRect().height;
    m.style.top = Math.max(4, r.bottom - h) + 'px';
  }
  function roleName(r){ return t({ admin: 'Admin', tester: 'Tester' }[r] || 'Member'); }
  //#endregion

  //#region [Dialog]
  function openOptions(){
    state.list = null; state.admin = false; state.users = null; state.uq = '';
    S.ui.dialog({ title: 'Tool options', wide: true, html: '<div class="tlo" id="tlo"></div>', onOpen: function(){ draw(); }, onClose: function(){ state.list = null; } });
    if (S.auth.user()) S.auth.refresh().then(draw);
  }

  function box(){ return document.getElementById('tlo'); }

  function nameOf(info){ var vi = S.i18n.lang() === 'vi'; return info.name ? (vi ? info.name.vi || info.name.en : info.name.en || info.name.vi) : info.id; }
  function descOf(info){ var vi = S.i18n.lang() === 'vi'; return info.desc ? (vi ? info.desc.vi || info.desc.en : info.desc.en || info.desc.vi) || '' : ''; }
  function kb(n){ return n ? (n < 1024 ? n + ' B' : Math.round(n / 1024) + ' KB') : ''; }
  function newer(a, b){ var x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }

  function card(info, right, extra){
    return '<div class="tlo-card" data-id="' + esc(info.id) + '"><span class="tlo-ic"><i class="' + esc(info.icon || 'fa-solid fa-puzzle-piece') + '"></i></span>' +
      '<div class="tlo-txt"><b>' + esc(nameOf(info)) + '</b><small>' + esc([descOf(info), 'v' + info.version, kb(info.size)].filter(Boolean).join(' · ')) + '</small>' + (extra || '') + '</div>' +
      '<div class="tlo-acts">' + right + '</div></div>';
  }

  function draw(){
    var el = box();
    if (!el) return;
    var u = S.auth.user();
    if (!u) {
      el.innerHTML = '<div class="tlo-empty"><i class="fa-solid fa-toolbox"></i><p>' + esc(t('Some extra tools are only for signed-in accounts that have access. Signing in is optional: everything else in Studio works without it.')) + '</p>' +
        '<button class="btn btn-primary" data-tlo="signin"' + (S.auth.busy() ? ' disabled' : '') + '><i class="fa-brands fa-google"></i>' + esc(t('Sign in with Google')) + '</button></div>';
      return;
    }
    S.toolHub.installed().then(function(inst){
      if (!box()) return;
      var have = {}; inst.forEach(function(x){ have[x.id] = x; });
      var head = '<div class="tlo-me">' + avatar(u, 'tlo-avt') + '<div><b>' + esc(u.name) + '</b><small>' + esc(u.email) + '</small></div><span class="tlo-role r-' + esc(u.role) + '">' + esc(roleName(u.role)) + '</span>' +
        '<button class="btn btn-sm" data-tlo="signout"><i class="fa-solid fa-arrow-right-from-bracket"></i>' + esc(t('Sign out')) + '</button></div>';
      var instHtml = inst.length ? inst.map(function(x){
        var busy = state.busy[x.id];
        return card(x.info || x, '<button class="btn btn-sm" data-tlo="remove"' + (busy ? ' disabled' : '') + '>' + esc(t('Remove')) + '</button>');
      }).join('') : '<p class="tlo-none">' + esc(t('No tools downloaded yet.')) + '</p>';
      var avail;
      if (state.loading) avail = '<p class="tlo-none"><i class="fa-solid fa-circle-notch fa-spin"></i> ' + esc(t('Loading…')) + '</p>';
      else if (!state.list) avail = '<p class="tlo-none">' + esc(t('Click “Load tool list” to see the tools your account can download.')) + '</p>';
      else if (!state.list.length) avail = '<p class="tlo-none">' + esc(t('There are no tools for your account yet.')) + '</p>';
      else avail = state.list.map(function(info){
        var h = have[info.id], busy = state.busy[info.id], btn;
        if (busy) btn = '<button class="btn btn-sm" disabled><i class="fa-solid fa-circle-notch fa-spin"></i>' + esc(t(busy)) + '</button>';
        else if (!h) btn = '<button class="btn btn-sm btn-primary" data-tlo="install"><i class="fa-solid fa-download"></i>' + esc(t('Download tool')) + '</button>';
        else if (newer(info.version, h.version)) btn = '<button class="btn btn-sm btn-primary" data-tlo="install"><i class="fa-solid fa-rotate"></i>' + esc(t('Update to v{0}', info.version)) + '</button>';
        else btn = '<span class="tlo-tag"><i class="fa-solid fa-check"></i>' + esc(t('Installed')) + '</span>';
        if (state.admin) btn += '<button class="icon-btn" data-tlo="unpublish" title="' + esc(t('Unpublish (admin)')) + '"><i class="fa-regular fa-trash-can"></i></button>';
        var who = state.admin ? '<small class="tlo-who"><i class="fa-solid fa-lock"></i>' + esc([].concat((info.roles || []).map(roleName), info.emails || []).join(', ') || t('Admins only')) + '</small>' : '';
        return card(info, btn, who);
      }).join('');
      el.innerHTML = head +
        '<div class="tlo-sec"><span>' + esc(t('Installed')) + '</span></div>' + instHtml +
        '<div class="tlo-sec"><span>' + esc(t('Available for you')) + '</span>' +
          (state.admin ? '<button class="btn btn-sm" data-tlo="publish"><i class="fa-solid fa-upload"></i>' + esc(t('Publish a tool…')) + '</button>' : '') +
          '<button class="btn btn-sm" data-tlo="load"' + (state.loading ? ' disabled' : '') + '><i class="fa-solid fa-rotate"></i>' + esc(t('Load tool list')) + '</button></div>' + avail +
        (u.role === 'admin' ? usersHtml() : '');
    });
  }

  function usersHtml(){
    var head = '<div class="tlo-sec"><span>' + esc(t('Users')) + '</span>' +
      (state.users ? '<div class="field search tlo-uq"><input id="tloUq" spellcheck="false" placeholder="' + esc(t('Search email or name')) + '" value="' + esc(state.uq) + '"><i class="fa-solid fa-magnifying-glass"></i></div>' : '') +
      '<button class="btn btn-sm" data-tlo="users"' + (state.uLoading ? ' disabled' : '') + '><i class="fa-solid fa-users"></i>' + esc(t(state.users ? 'Refresh' : 'Show users')) + '</button></div>';
    if (!state.users) return head + '<p class="tlo-none">' + esc(t('Everyone who has signed in. Change a role to give or take away access.')) + '</p>';
    if (!state.users.length) return head + '<p class="tlo-none">' + esc(t('No one matches.')) + '</p>';
    var opts = [['user', 'Member'], ['tester', 'Tester'], ['admin', 'Admin']];
    return head + '<div class="tlo-users">' + state.users.map(function(x){
      var me = x.id === state.me, busy = state.busy['u:' + x.id];
      return '<div class="tlo-user" data-uid="' + esc(x.id) + '">' + avatar(x, 'tlo-uavt') + '<div class="tlo-txt"><b>' + esc(x.name) + (me ? ' <small class="tlo-you">(' + esc(t('you')) + ')</small>' : '') + '</b><small>' + esc(x.email) + ' · ' + esc(t('last seen {0}', new Date(x.lastLogin * 1000).toLocaleDateString())) + '</small></div>' +
        '<div class="field tlo-rsel"><select data-tlo-role' + (me || busy ? ' disabled' : '') + ' title="' + esc(me ? t('You can not change your own role.') : t('Role')) + '">' +
        opts.map(function(o){ return '<option value="' + o[0] + '"' + (x.role === o[0] ? ' selected' : '') + '>' + esc(t(o[1])) + '</option>'; }).join('') + '</select></div></div>';
    }).join('') + '</div>';
  }

  var uqTimer = 0;
  function loadUsers(){
    state.uLoading = true; draw();
    return S.toolHub.users(state.uq).then(function(j){ state.users = j.users || []; state.me = j.me; }, function(e){ S.ui.toast(t('Could not load users ({0}).', e.code || e.message), 'err'); })
      .then(function(){
        state.uLoading = false;
        var had = document.activeElement && document.activeElement.id === 'tloUq';
        draw();
        if (had) setTimeout(function(){ var i = document.getElementById('tloUq'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 60);
      });
  }
  document.addEventListener('input', function(e){
    if (e.target.id !== 'tloUq') return;
    state.uq = e.target.value; clearTimeout(uqTimer); uqTimer = setTimeout(loadUsers, 350);
  });
  document.addEventListener('change', function(e){
    var sel = e.target.closest && e.target.closest('[data-tlo-role]');
    if (!sel || !box() || !box().contains(sel)) return;
    var id = sel.closest('.tlo-user').dataset.uid, x = (state.users || []).filter(function(u){ return u.id === id; })[0];
    state.busy['u:' + id] = 1;
    S.toolHub.setRole(id, sel.value).then(function(j){
      if (x) x.role = j.user.role;
      S.ui.toast(t('{0} is now {1}.', j.user.name, roleName(j.user.role)), 'ok');
    }, function(e){ S.ui.toast(t('Could not change the role ({0}).', e.code || e.message), 'err'); })
      .then(function(){ delete state.busy['u:' + id]; draw(); });
  });

  function loadList(){
    state.loading = true; draw();
    return S.toolHub.list().then(function(j){ state.list = j.tools || []; state.admin = !!j.admin; }, function(e){
      state.list = null; S.ui.toast(e.code === 'auth' ? t('Please sign in again.') : t('Could not load the tool list ({0}).', e.code || e.message), 'err');
    }).then(function(){ state.loading = false; draw(); });
  }

  function onClick(e){
    var b = e.target.closest('[data-tlo]');
    if (!b || !box() || !box().contains(b)) return;
    var a = b.dataset.tlo, c = b.closest('.tlo-card'), id = c && c.dataset.id;
    if (a === 'signin') { S.auth.signIn().then(function(u){ if (u) openOptions(); }); return; }
    if (a === 'signout') { S.auth.signOut(); return; }
    if (a === 'load') return loadList();
    if (a === 'users') return loadUsers();
    if (a === 'publish') return publishForm();
    if (a === 'install') {
      var info = state.list.filter(function(x){ return x.id === id; })[0];
      state.busy[id] = 'Downloading…'; draw();
      S.toolHub.install(info).then(function(){ S.ui.toast(t('“{0}” is ready in the Tools menu.', nameOf(info)), 'ok'); },
        function(e){ S.ui.toast(t('Could not download the tool ({0}).', e.code || e.message), 'err'); })
        .then(function(){ delete state.busy[id]; draw(); });
      return;
    }
    if (a === 'remove') {
      state.busy[id] = 'Removing…';
      S.toolHub.remove(id).then(function(){ delete state.busy[id]; draw(); });
      return;
    }
    if (a === 'unpublish') {
      S.ui.confirm('Unpublish tool', t('Remove “{0}” from the server? Nobody will be able to download it, and it stops working for everyone at their next start.', id), 'Unpublish').then(function(ok){
        if (!ok) return openOptions();
        S.toolHub.unpublish(id).then(function(){ S.ui.toast(t('Unpublished.'), 'ok'); }, function(e){ S.ui.toast(t('Could not unpublish ({0}).', e.code || e.message), 'err'); })
          .then(function(){ openOptions(); loadList(); });
      });
    }
  }
  document.addEventListener('click', onClick);
  //#endregion

  //#region [Publish] admin đăng / cập nhật công cụ (tool.js + tool.css từ máy)
  function publishForm(){
    var html = '<div class="tlo-form">' +
      '<label class="field-lab">' + esc(t('Tool id (a-z, 0-9, -)')) + '</label><div class="field"><input id="tpId" spellcheck="false" placeholder="map-scanner"></div>' +
      '<label class="field-lab">' + esc(t('Version')) + '</label><div class="field"><input id="tpVer" spellcheck="false" value="1.0.0"></div>' +
      '<label class="field-lab">' + esc(t('Name (English / Vietnamese)')) + '</label><div class="tlo-2"><div class="field"><input id="tpNe"></div><div class="field"><input id="tpNv"></div></div>' +
      '<label class="field-lab">' + esc(t('Description (English / Vietnamese)')) + '</label><div class="tlo-2"><div class="field"><input id="tpDe"></div><div class="field"><input id="tpDv"></div></div>' +
      '<label class="field-lab">' + esc(t('Icon (Font Awesome class)')) + '</label><div class="field"><input id="tpIc" spellcheck="false" value="fa-solid fa-puzzle-piece"></div>' +
      '<label class="field-lab">' + esc(t('Who can download (admins always can)')) + '</label><div class="tlo-roles"><label><input type="checkbox" id="tpRt" checked> ' + esc(t('Tester')) + '</label><label><input type="checkbox" id="tpRu"> ' + esc(t('Member')) + ' (' + esc(t('every signed-in account')) + ')</label></div>' +
      '<label class="field-lab">' + esc(t('Extra emails, one per line')) + '</label><div class="field"><textarea id="tpEm" rows="2" spellcheck="false"></textarea></div>' +
      '<label class="field-lab">' + esc(t('Files: tool.js (required) and tool.css (optional)')) + '</label><input type="file" id="tpFiles" accept=".js,.css" multiple>' +
      '<p class="field-err" id="tpErr" hidden></p></div>';
    var files = { js: '', css: '' };
    S.ui.dialog({
      title: 'Publish a tool', ok: 'Publish', html: html,
      onOpen: function(d){
        // Sửa công cụ đã có: điền sẵn từ danh sách
        d.querySelector('#tpId').addEventListener('change', function(){
          var cur = (state.list || []).filter(function(x){ return x.id === this.value.trim(); }, this)[0];
          if (!cur) return;
          var bump = String(cur.version).split('.').map(Number); bump[2] = (bump[2] || 0) + 1;
          d.querySelector('#tpVer').value = bump.join('.');
          d.querySelector('#tpNe').value = cur.name && cur.name.en || ''; d.querySelector('#tpNv').value = cur.name && cur.name.vi || '';
          d.querySelector('#tpDe').value = cur.desc && cur.desc.en || ''; d.querySelector('#tpDv').value = cur.desc && cur.desc.vi || '';
          d.querySelector('#tpIc').value = cur.icon || '';
          d.querySelector('#tpRt').checked = (cur.roles || []).indexOf('tester') >= 0; d.querySelector('#tpRu').checked = (cur.roles || []).indexOf('user') >= 0;
          d.querySelector('#tpEm').value = (cur.emails || []).join('\n');
        });
        d.querySelector('#tpFiles').addEventListener('change', function(){
          files = { js: '', css: '' };
          [].forEach.call(this.files, function(f){
            f.text().then(function(s){ if (/\.css$/i.test(f.name)) files.css = s; else files.js = s; });
          });
        });
      },
      onOk: function(d){
        var v = function(id){ return d.querySelector(id).value.trim(); }, er = d.querySelector('#tpErr');
        var o = {
          id: v('#tpId'), version: v('#tpVer'), icon: v('#tpIc'),
          name: { en: v('#tpNe'), vi: v('#tpNv') }, desc: { en: v('#tpDe'), vi: v('#tpDv') },
          roles: [d.querySelector('#tpRt').checked && 'tester', d.querySelector('#tpRu').checked && 'user'].filter(Boolean),
          emails: v('#tpEm').split(/[\s,;]+/).filter(Boolean), js: files.js, css: files.css
        };
        var msg = !/^[a-z0-9][a-z0-9-]{1,39}$/.test(o.id) ? 'The id must be 2–40 characters: a-z, 0-9 and -.' :
          !/^\d+\.\d+\.\d+$/.test(o.version) ? 'The version must look like 1.0.0.' : !o.js.trim() ? 'Choose the tool.js file.' : '';
        if (msg) { er.textContent = t(msg); er.hidden = false; return false; }
        S.toolHub.publish(o).then(function(){ S.ui.toast(t('Published “{0}” v{1}.', o.id, o.version), 'ok'); openOptions(); loadList(); },
          function(e){ S.ui.toast(t('Could not publish ({0}).', e.code || e.message), 'err'); });
        return true;
      }
    }).then(function(v){ if (!v) { openOptions(); if (state.admin) loadList(); } });
  }
  //#endregion

  S.toolOptions = { open: openOptions, accountMenu: accountMenu };
  S.auth.on(function(){ paintButton(); draw(); });
  S.toolHub.on(function(){ draw(); });
  S.i18n.on(paintButton);
  paintButton();
})(window.Studio = window.Studio || {});
