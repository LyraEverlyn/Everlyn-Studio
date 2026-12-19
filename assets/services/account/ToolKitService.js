/**
 * <summary>
 * [Tool kit] Template + hướng dẫn viết công cụ (mục "Template & guide" ở tab Publish của Tool manager).
 * - Template: thư mục assets/data/template/ (tool.json, index.html, css/, js/, lang/, icon.svg, README). Có phiên bản riêng
 *   (VERSION, cũng ghi trong tool.json "template"); đổi template thì tăng VERSION + ghi bảng "Template versions" trong hướng dẫn.
 * - Hướng dẫn: assets/data/tool-guide/guide.en.md / guide.vi.md (Markdown, vẽ bằng S.markdown).
 * - Tải template = đọc các tệp trong FILES rồi đóng thành .zip ngay trong trình duyệt (zip "store", không nén).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var VERSION = '1.1.0';
  var BASE = 'assets/data/';
  /** <summary>Mọi tệp của template (thêm tệp mới thì ghi vào đây).</summary> */
  var FILES = ['tool.json', 'index.html', 'css/base.css', 'css/style.css', 'js/standalone.js', 'js/app.js', 'lang/vi.json', 'icon.svg', 'README.md', 'README.vi.md'];

  function get(p, bin){
    return fetch(BASE + p + '?v=' + encodeURIComponent(VERSION + '-' + (S.version || '')), { cache: 'no-cache', credentials: 'omit' })
      .then(function(r){ if (!r.ok) throw new Error(p + ' ' + r.status); return bin ? r.arrayBuffer() : r.text(); });
  }

  //#region [Zip] zip "store" tối giản: local header + central directory, CRC-32, tên UTF-8
  var CRC = (function(){ var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8){ var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  /** <summary>[{ name, data: Uint8Array }] → Blob application/zip.</summary> */
  function zip(entries){
    var enc = new TextEncoder(), parts = [], central = [], off = 0, d = new Date();
    var time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    entries.forEach(function(e){
      var name = enc.encode(e.name), data = e.data, crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(h.buffer, name, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(c.buffer, name);
      off += 30 + name.length + data.length;
    });
    var size = central.reduce(function(n, b){ return n + (b.byteLength || b.length); }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, size, true); end.setUint32(16, off, true);
    return new Blob(parts.concat(central, [end.buffer]), { type: 'application/zip' });
  }
  //#endregion

  S.toolKit = {
    VERSION: VERSION,
    FILES: FILES,
    /** <summary>Hướng dẫn viết công cụ (Markdown) theo ngôn ngữ giao diện, thiếu thì tiếng Anh.</summary> */
    guide: function(lang){
      var l = lang || S.i18n.lang();
      return get('tool-guide/guide.' + l + '.md').catch(function(e){ if (l === 'en') throw e; return get('tool-guide/guide.en.md'); });
    },
    /** <summary>Tải riêng js/standalone.js của template hiện tại (bản dự phòng Studio luôn giữ, để chép vào công cụ cũ hoặc thay bản hỏng).</summary> */
    standalone: function(){
      return get('template/js/standalone.js', true).then(function(b){
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([b], { type: 'text/javascript' })); a.download = 'standalone.js';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function(){ URL.revokeObjectURL(a.href); }, 4000);
        return 'standalone.js';
      });
    },
    /** <summary>Tải template: đóng zip "everlyn-tool-template-&lt;VERSION&gt;.zip" (thư mục my-tool/ bên trong) và lưu về máy.</summary> */
    download: function(){
      return Promise.all(FILES.map(function(p){ return get('template/' + p, true).then(function(b){ return { name: 'my-tool/' + p, data: new Uint8Array(b) }; }); }))
        .then(function(entries){
          var a = document.createElement('a'), name = 'everlyn-tool-template-' + VERSION + '.zip';
          a.href = URL.createObjectURL(zip(entries)); a.download = name;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function(){ URL.revokeObjectURL(a.href); }, 4000);
          return name;
        });
    },
    zip: zip
  };
})(window.Studio = window.Studio || {});
