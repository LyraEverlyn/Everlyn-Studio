/**
 * My tool — made from the Everlyn Studio tool template 1.0.0.
 * Studio runs this page in a tab. Two globals are ready before this file runs:
 *   window.Studio  the Studio app (use only the APIs listed in the tool guide)
 *   window.tool    this tool: id, version, t(), lang(), file(), url(), go(), onLang(), onTheme()
 */
(function(S, tool){
  'use strict';
  var t = tool.t;
  var PREF = 'tool.' + tool.id; // keep your settings under your own key

  //#region [State]
  var state = S.prefs.get(PREF, { name: '' });
  function save(){ S.prefs.set(PREF, state); }
  //#endregion

  //#region [View]
  var $ = function(sel){ return document.querySelector(sel); };
  function render(){
    $('#name').value = state.name;
    $('#out').textContent = state.name ? t('Hello, {0}!', state.name) : '';
  }
  //#endregion

  //#region [Actions]
  var actions = {
    greet: function(){
      state.name = $('#name').value.trim();
      save(); render();
      if (!state.name) S.ui.toast(t('Type a name first.'));
    },
    copy: async function(){
      try { await navigator.clipboard.writeText($('#out').textContent); S.ui.toast(t('Copied.'), 'ok'); }
      catch (e) { S.ui.toast(t('Could not copy.'), 'err'); }
    }
  };
  // One listener for every button with data-act
  document.addEventListener('click', function(e){
    var b = e.target.closest('[data-act]');
    if (b && actions[b.dataset.act]) actions[b.dataset.act]();
  });
  $('#name').addEventListener('keydown', function(e){ if (e.key === 'Enter') actions.greet(); });
  //#endregion

  //#region [Boot]
  // Without onLang the page reloads when the language changes; with it, only redraw what JS wrote.
  tool.onLang(render);
  render();
  //#endregion
})(window.Studio, window.tool);
