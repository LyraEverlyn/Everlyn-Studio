/**
 * <summary>
 * [Cursor skins] Kiểu dáng ("skin") cho con trỏ soạn thảo của Monaco: phát sáng, viên thuốc, chữ I, chuyển màu...
 * - Skin = thuộc tính data-caret trên <html>; CSS ở CursorSkinView.css (màu luôn lấy từ --ed-cursor của nền code đang chọn).
 * - Bề rộng con trỏ dạng Line theo skin (cursorWidth của Monaco), SettingsView.js đọc qua S.cursorSkin.width().
 * - Thẻ xem trước trong Editor settings › Editor › Cursor dùng chung CSS với con trỏ thật (.cs-demo[data-caret]).
 * Bật/đổi: Editor settings › Editor › Cursor, hoặc Features › View › Cursor skin.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Skins] id, tên, mô tả, bề rộng (px) khi con trỏ là dạng Line
  var SKINS = [
    { id: 'classic', name: 'Classic', note: 'A plain thin line', w: 2 },
    { id: 'soft', name: 'Soft', note: 'Rounded line with a faint shine', w: 2 },
    { id: 'glow', name: 'Glow', note: 'A line that glows softly', w: 2 },
    { id: 'pill', name: 'Pill', note: 'A thicker bar with round ends', w: 4 },
    { id: 'beam', name: 'I-beam', note: 'Small caps on top and bottom, easy to spot', w: 2 },
    { id: 'gradient', name: 'Gradient', note: 'Fades from the cursor color into the keyword color', w: 3 },
    { id: 'halo', name: 'Halo', note: 'A bright core inside a see-through glass bar', w: 6 }
  ];
  //#endregion

  /** <summary>Skin theo id (không có thì Classic).</summary> */
  function find(id){ return SKINS.filter(function(s){ return s.id === id; })[0] || SKINS[0]; }

  /** <summary>Áp skin đang chọn lên toàn trang (<html data-caret>).</summary> */
  function apply(){
    var id = S.settings ? S.settings.get('cursorSkin') : 'classic';
    document.documentElement.dataset.caret = find(id).id;
  }

  /** <summary>HTML các thẻ chọn skin, mỗi thẻ có con trỏ mẫu nhấp nháy trên nền code thật. cur = id đang chọn.</summary> */
  function cardsHtml(cur){
    var t = S.i18n ? S.i18n.t : function(x){ return x; }, esc = S.ui.esc;
    return SKINS.map(function(s){
      return '<button class="th-card cs-card' + (s.id === cur ? ' on' : '') + '" data-caret-pick="' + s.id + '">' +
        '<span class="cs-demo" data-caret="' + s.id + '" aria-hidden="true"><span class="cs-code"><i class="cs-k">local</i> hp <i class="cs-o">=</i> <i class="cs-n">100</i></span><span class="cs-cursor"></span></span>' +
        '<b>' + esc(t(s.name)) + '</b><small>' + esc(t(s.note)) + '</small></button>';
    }).join('');
  }

  apply();
  if (S.settings) S.settings.on(function(k){ if (k === 'cursorSkin') apply(); });

  S.cursorSkin = {
    SKINS: SKINS, apply: apply, cardsHtml: cardsHtml,
    /** <summary>Bề rộng (px) con trỏ dạng Line của skin id.</summary> */
    width: function(id){ return find(id).w; }
  };
})(window.Studio = window.Studio || {});
