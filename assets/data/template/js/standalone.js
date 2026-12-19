/**
 * DO NOT CHANGE — lets this tool run on its own, outside Studio (any browser, VS Code live preview…).
 * Inside Studio this file does nothing: Studio has already given the page window.Studio and window.tool.
 * On its own it gives the page a small stand-in for both, so app.js runs unchanged:
 *   - [[English text]] in the page is shown in English, or in Vietnamese from lang/vi.json when the browser
 *     language is Vietnamese (needs a local server such as live preview; file:// pages stay in English).
 *   - Studio.prefs keeps settings in localStorage, Studio.ui.toast shows a small message box.
 *   - Things only Studio has (the open project, the editor, signing in) answer "nothing": editors.workspace() → null,
 *     auth.user() → null, tool.file() → null. Make your tool handle that (for example, disable "Save to project").
 */
(function(){
  'use strict';
  if (window.tool && window.Studio) return; // inside Studio

  //#region [Language]
  var lang = /^vi\b/i.test(navigator.language || '') ? 'vi' : 'en', dict = {}, langFns = [];
  function t(s){
    var a = arguments, txt = (lang === 'vi' && dict[s]) || s;
    return String(txt).replace(/\{(\d+)\}/g, function(m, i){ return a[+i + 1] != null ? a[+i + 1] : m; });
  }
  var KEY = /\[\[([\s\S]+?)\]\]/g, ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'value'];
  var texts = [], attrs = [], title = null;
  /** First run: remember every text / attribute that holds [[…]], then fill them in. */
  function scan(){
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) if (/\[\[/.test(n.nodeValue)) texts.push({ n: n, src: n.nodeValue });
    document.querySelectorAll('*').forEach(function(el){
      ATTRS.forEach(function(a){ var v = el.getAttribute(a); if (v && /\[\[/.test(v)) attrs.push({ el: el, a: a, src: v }); });
    });
    if (/\[\[/.test(document.title)) title = document.title;
  }
  function fill(src){ return src.replace(KEY, function(m, k){ return t(k.trim()); }); }
  function apply(){
    texts.forEach(function(x){ x.n.nodeValue = fill(x.src); });
    attrs.forEach(function(x){ x.el.setAttribute(x.a, fill(x.src)); });
    if (title) document.title = fill(title);
    document.documentElement.lang = lang;
  }
  //#endregion

  //#region [Studio stand-in]
  var box = null;
  function toast(msg, type){
    if (!box) { box = document.createElement('div'); box.className = 'sa-toasts'; document.body.appendChild(box); }
    var d = document.createElement('div');
    d.className = 'sa-toast' + (type ? ' ' + type : '');
    d.textContent = msg;
    box.appendChild(d);
    setTimeout(function(){ d.remove(); }, 4000);
  }
  var store = 'everlyn-tool:';
  window.Studio = {
    standalone: true,
    prefs: {
      get: function(k, def){ try { var v = localStorage.getItem(store + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
      set: function(k, v){ try { localStorage.setItem(store + k, JSON.stringify(v)); } catch (e) {} }
    },
    ui: {
      toast: function(msg, type){ toast(String(msg), type); },
      esc: function(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); },
      confirm: function(title, msg){ return Promise.resolve(window.confirm(msg || title)); },
      prompt: function(title, def){ var v = window.prompt(title, def || ''); return Promise.resolve(v == null ? null : v); }
    },
    auth: { user: function(){ return null; } },
    editors: {
      workspace: function(){ return null; },
      open: function(){ toast(t('Open this tool in Everlyn Studio to use projects.')); },
      openBeside: function(){ toast(t('Open this tool in Everlyn Studio to use projects.')); }
    }
  };
  var folder = location.pathname.replace(/\/[^/]*$/, '').split('/').pop() || 'tool';
  window.tool = {
    id: folder, version: '0.0.0', standalone: true,
    lang: function(){ return lang; },
    t: t,
    file: function(){ return null; },
    url: function(p){ return p; },
    files: function(){ return []; },
    go: function(p){ location.href = p; },
    open: function(){}, close: function(){ window.close(); },
    onLang: function(fn){ if (typeof fn === 'function') langFns.push(fn); },
    onTheme: function(){}
  };
  //#endregion

  //#region [Start] this script sits right before app.js at the end of <body>, so the page is already there
  // Vietnamese text is read right away (before app.js runs), so every t('…') in app.js is already translated
  if (lang === 'vi') try {
    var x = new XMLHttpRequest();
    x.open('GET', 'lang/vi.json', false);
    x.send();
    if (x.status === 200 || (x.status === 0 && x.responseText)) dict = JSON.parse(x.responseText);
  } catch (e) { /* file:// or no lang/vi.json: stay in English */ }
  scan(); apply();
  //#endregion
})();
