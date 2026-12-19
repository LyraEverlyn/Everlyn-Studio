/**
 * My tool — made from the Everlyn Studio tool template 1.0.1.
 * Studio runs this page in a tab. Two globals are ready before this file runs:
 *   window.Studio  the Studio app (use only the APIs listed in the tool guide)
 *   window.tool    this tool: id, version, t(), lang(), file(), url(), go(), onLang(), onTheme()
 *
 * Blocks marked "DO NOT CHANGE" connect this page to Studio: leave them as they are.
 * Write your own code only between "YOUR CODE IS HERE" and "END OF YOUR CODE".
 */

// ==================== DO NOT CHANGE ====================
(function(S, tool){
  'use strict';
  var t = tool.t;                                                  // translate: t('Text {0}', value)
  var PREF = 'tool.' + tool.id;                                    // your settings key (unique per tool)
  var $ = function(sel){ return document.querySelector(sel); };   // shortcut for querySelector
  var actions = {};                                                // buttons with data-act="name" call actions.name()
  var render = function(){};                                       // redraw; also called when the language changes
// ================= END OF DO NOT CHANGE =================


  // ==================== YOUR CODE IS HERE ====================

  //#region [State]
  var state = S.prefs.get(PREF, { name: '' });
  function save(){ S.prefs.set(PREF, state); }
  //#endregion

  //#region [View]
  render = function(){
    $('#name').value = state.name;
    $('#out').textContent = state.name ? t('Hello, {0}!', state.name) : '';
  };
  //#endregion

  //#region [Actions]
  actions.greet = function(){
    state.name = $('#name').value.trim();
    save(); render();
    if (!state.name) S.ui.toast(t('Type a name first.'));
  };
  actions.copy = async function(){
    try { await navigator.clipboard.writeText($('#out').textContent); S.ui.toast(t('Copied.'), 'ok'); }
    catch (e) { S.ui.toast(t('Could not copy.'), 'err'); }
  };
  $('#name').addEventListener('keydown', function(e){ if (e.key === 'Enter') actions.greet(); });
  //#endregion

  // ==================== END OF YOUR CODE ====================


// ==================== DO NOT CHANGE ====================
  // One listener for every button with data-act
  document.addEventListener('click', function(e){
    var b = e.target.closest('[data-act]');
    if (b && actions[b.dataset.act]) actions[b.dataset.act]();
  });
  // Without onLang the page reloads when the language changes; with it, only render() runs again.
  tool.onLang(function(){ render(); });
  render();
})(window.Studio, window.tool);
// ================= END OF DO NOT CHANGE =================
