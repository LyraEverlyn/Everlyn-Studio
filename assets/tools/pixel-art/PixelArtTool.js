/**
 * <summary>
 * [Pixel art] Công cụ "Image to pixel art" (menu Tools): biến một ảnh thành script Lua dựng bức tranh bằng khối màu trong Mini World.
 * - Mở thành tab công cụ 'view:pixel-art' trong vùng editor (EditorView.js registerView), chia màn hình được như tab tệp.
 * - Ảnh → thu nhỏ về W × H khối → mỗi điểm ảnh lấy màu gần nhất trong bảng 251 màu (công thức "redmean"),
 *   có thể khuếch tán sai số Floyd–Steinberg → mỗi màu = một khối (họ 16 ID × 16 data, vd. Xi măng tô màu 667–682).
 * - Script sinh ra: người chủ phòng nhận Đá Lạ (804) + túi tên lửa; đặt Đá Lạ ở góc dưới trái của tranh, nhấp vào để xây.
 *   Xây theo từng ô (chunk): dịch chuyển người xây tới cạnh ô để vùng đó được nạp, chờ vài tick rồi đặt SPEED khối mỗi tick.
 *   API dùng đều có trong tài liệu hiện tại: Block:setBlockAll, Player:setPosition / setActionAttrState / notifyGameInfo2Self,
 *   Backpack:setGridItem, Graphics:makeGraphicsText, sự kiện Game.RunTime / Block.Add / Player.ClickBlock / Game.AnyPlayer.EnterGame.
 * - Save to project ghi creative/&lt;nhóm&gt;/&lt;tên&gt;.lua rồi mở tệp đó. Tùy chọn được nhớ trong S.prefs 'pixelArt' (không lưu ảnh).
 * Bảng màu và bảng khối lấy từ công cụ ImageToLua cũ của Lyra Everlyn.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var t = S.i18n.t, esc = S.ui.esc, E = S.editors, W = S.Workspace;
  var PATH = 'view:pixel-art';

  //#region [Palette] 251 màu + ô trong suốt (số uint32 = byte R, G, B, A little-endian)
  var PALETTE_U32 = [4292005375,4291869688,4293377761,4293510353,4293511877,4294696635,4294763955,4294110130,4292599730,4291421896,4291358172,4291032304,4291099135,4289981695,4289913087,4290563327,4278255616,4294967295,4291349719,4287736831,4286631167,4286767359,4288542207,4288474854,4289061317,4289189541,4291087232,4293582464,4294628481,4294560400,4292520095,4292582835,4292383694,4289826804,4288322287,4285756389,4287783664,4291324090,4291655061,4291528313,4294358372,4294427471,4292989005,4289508941,4286891905,4286698926,4285917148,4285985279,4283422207,4283283455,4284844799,4288981692,4293848814,4292927712,4286548129,4282609919,4280723455,4280863487,4284018431,4283949524,4284861596,4285184870,4288325158,4292527654,4294358569,4294288706,4290800476,4290926462,4290529195,4286202092,4283454447,4281746420,4284686057,4289734556,4290198119,4290072895,4294153761,4294224131,4292131840,4287141376,4283477836,4283089803,4281982157,4282117119,4278698495,4278229247,4280440831,4284706445,4290624957,4288585374,4282930553,4280177140,4278226171,4278236159,4281719037,4281584320,4282561404,4282884163,4286286080,4290882560,4293237507,4293232670,4289415481,4289803614,4289340558,4284488664,4281678309,4281282515,4284160194,4288814971,4289211729,4288626480,4291982873,4291921922,4289173248,4285233408,4282158648,4281900904,4281054383,4281188603,4278231295,4278222069,4279847654,4282469485,4285887861,4284572001,4281811037,4279583704,4278217967,4278226943,4280658169,4280589726,4281305941,4281498926,4284246272,4287595264,4290606850,4290798869,4287837480,4288685893,4288289642,4283897005,4280821958,4280032439,4283371144,4287370314,4287765297,4286456602,4288759565,4288370433,4284768256,4282404096,4280311323,4280183091,4279728002,4279730165,4278218751,4278211046,4278990527,4281218126,4282532418,4280361249,4280493886,4278201565,4278218239,4278234111,4278245119,4278250158,4279754084,4283680768,4289052416,4292130816,4293562624,4294926889,4294856496,4293525602,4294901930,4284617157,4278190293,4282652671,4283891957,4294508757,4294909797,4294859325,4294932777,4294946816,4294960384,4290177309,4285982208,4278452086,4278255558,4278250239,4278240511,4278227455,4278205951,4294045676,4287331680,4286213716,4292663503,4282412799,4282428415,4282439679,4278255615,4282515438,4284088242,4289654889,4292542308,4294967064,4294952000,4294937156,4294864211,4294921596,4294656224,4286660863,4283585279,4286614271,4289429759,4294738154,4294936755,4294942348,4294947202,4294957184,4294967172,4293656487,4291491513,4287692748,4286709748,4287496191,4286572031,4286632447,4286619391,4289635472,4283385655,4281872934,4288450680,4292928511,4292341759,4292211967,4292738303,4292606968,4292868589,4292801245,4293783761,4294571473,4294964185,4294699734,4294304479,4294435048,4294170095,4293122298,4293124348];
  var EMPTY = 255; // điểm ảnh trong suốt: không đặt khối
  var PALETTE = PALETTE_U32.map(function(v){ return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255]; });
  // Màu thứ i → {data (0..15), độ lệch ID so với khối đầu của họ (0..15)}
  var LUA_PALETTE = '{1,1},{1,0},{2,0},{3,0},{4,0},{5,0},{6,0},{7,0},{8,0},{9,0},{10,0},{11,0},{12,0},{13,0},{14,0},{15,0},{3,2},{0,0},{2,2},{1,2},{10,4},{15,1},{14,1},{13,1},{12,1},{11,1},{10,1},{9,1},{8,1},{0,3},{6,1},{5,1},{4,1},{3,1},{2,1},{4,2},{0,6},{6,2},{7,2},{8,2},{9,2},{10,2},{11,2},{12,2},{13,2},{14,2},{15,2},{7,1},{1,3},{2,3},{3,3},{4,3},{5,3},{7,4},{6,4},{5,4},{4,4},{3,4},{2,4},{1,4},{3,13},{15,3},{14,3},{13,3},{12,3},{11,3},{10,3},{9,3},{8,3},{7,3},{6,3},{8,4},{9,4},{0,2},{11,4},{12,4},{13,4},{14,4},{15,4},{3,5},{1,5},{2,5},{0,5},{4,5},{5,5},{6,5},{7,5},{8,5},{0,8},{11,6},{10,6},{9,6},{8,6},{7,6},{6,6},{5,6},{4,6},{3,6},{2,6},{1,6},{5,2},{0,11},{14,5},{13,5},{12,5},{11,5},{10,5},{12,6},{13,6},{14,6},{15,6},{15,8},{1,7},{2,7},{3,7},{4,7},{5,7},{6,7},{7,7},{8,7},{9,7},{10,7},{11,7},{12,7},{13,7},{0,7},{0,12},{13,8},{0,1},{11,8},{10,8},{9,8},{8,8},{0,13},{6,8},{5,8},{4,8},{3,8},{2,8},{1,8},{0,10},{15,7},{0,14},{10,10},{1,9},{2,9},{3,9},{4,9},{5,9},{6,9},{7,9},{8,9},{9,9},{10,9},{11,9},{12,9},{13,9},{14,9},{15,9},{9,5},{1,10},{0,15},{2,11},{1,11},{15,5},{15,10},{14,10},{13,10},{12,10},{11,10},{0,9},{9,10},{8,10},{7,10},{6,10},{5,10},{4,10},{3,10},{2,10},{4,11},{5,11},{6,11},{7,11},{8,11},{9,11},{10,11},{11,11},{12,11},{13,11},{14,11},{15,11},{14,8},{1,12},{2,12},{3,12},{4,12},{5,12},{7,13},{6,13},{5,13},{4,13},{0,4},{2,13},{1,13},{7,8},{15,12},{14,12},{13,12},{12,12},{11,12},{10,12},{9,12},{8,12},{7,12},{6,12},{8,13},{9,13},{10,13},{11,13},{12,13},{13,13},{14,13},{15,13},{14,7},{1,14},{2,14},{3,14},{4,14},{5,14},{6,14},{7,14},{8,14},{9,14},{11,15},{10,15},{9,15},{8,15},{7,15},{6,15},{5,15},{4,15},{3,15},{2,15},{1,15},{12,8},{15,14},{14,14},{13,14},{12,14},{11,14},{10,14}';
  // Họ khối: 16 ID liên tiếp, mỗi ID 16 màu (data). Tên lấy theo Blocks.json.
  var FAMILIES = [
    { id: 667, name: 'Colored Cement' }, { id: 600, name: 'Cotton Block' }, { id: 616, name: 'Felt' },
    { id: 633, name: 'Glass Block' }, { id: 650, name: 'Glass Pane' }, { id: 1120, name: 'Old Silver Block' }
  ];
  var MARKER = 804; // Đá Lạ: khối đánh dấu chỗ bắt đầu
  //#endregion

  //#region [Convert] Ảnh → chỉ số màu
  /** <summary>Khoảng cách màu "redmean" (gần với mắt người hơn khoảng cách RGB thẳng).</summary> */
  function dist(r, g, b, p){
    var rm = (r + p[0]) / 2, dr = r - p[0], dg = g - p[1], db = b - p[2];
    return (512 + rm) * dr * dr + 1024 * dg * dg + (767 - rm) * db * db;
  }
  var near = new Map();
  /** <summary>Màu gần nhất trong bảng (nhớ kết quả theo từng màu RGB).</summary> */
  function nearest(r, g, b){
    r = r < 0 ? 0 : r > 255 ? 255 : Math.round(r); g = g < 0 ? 0 : g > 255 ? 255 : Math.round(g); b = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
    var k = (r << 16) | (g << 8) | b, hit = near.get(k);
    if (hit !== undefined) return hit;
    var best = 0, bd = Infinity;
    for (var i = 0; i < PALETTE.length; i++) { var d = dist(r, g, b, PALETTE[i]); if (d < bd) { bd = d; best = i; } }
    near.set(k, best);
    return best;
  }

  /**
   * <summary>Điểm ảnh RGBA → chỉ số màu (EMPTY nếu alpha &lt; 128). bg: [r,g,b] trộn nền cho chỗ trong suốt; dither: Floyd–Steinberg.</summary>
   */
  function quantize(rgba, w, h, dither, bg){
    var n = w * h, px = new Float32Array(n * 3), a = new Uint8Array(n), out = new Uint8Array(n), i;
    for (i = 0; i < n; i++) {
      var al = rgba[i * 4 + 3], r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
      if (bg) { r = (bg[0] * (255 - al) + r * al) / 255; g = (bg[1] * (255 - al) + g * al) / 255; b = (bg[2] * (255 - al) + b * al) / 255; al = 255; }
      px[i * 3] = r; px[i * 3 + 1] = g; px[i * 3 + 2] = b; a[i] = al;
    }
    function spread(x, y, er, eg, eb, f){
      if (x < 0 || x >= w || y >= h) return;
      var j = (y * w + x) * 3; px[j] += er * f; px[j + 1] += eg * f; px[j + 2] += eb * f;
    }
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      i = y * w + x;
      if (a[i] < 128) { out[i] = EMPTY; continue; }
      var k = nearest(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]);
      out[i] = k;
      if (dither) {
        var p = PALETTE[k], er = px[i * 3] - p[0], eg = px[i * 3 + 1] - p[1], eb = px[i * 3 + 2] - p[2];
        spread(x + 1, y, er, eg, eb, 7 / 16); spread(x - 1, y + 1, er, eg, eb, 3 / 16);
        spread(x, y + 1, er, eg, eb, 5 / 16); spread(x + 1, y + 1, er, eg, eb, 1 / 16);
      }
    }
    return out;
  }
  //#endregion

  //#region [Lua] Sinh script
  // col = cột tính từ trái, row = hàng tính từ dưới (theo ảnh). place: tọa độ khối; view: chỗ đưa người xây tới cho mỗi ô.
  var FACES = {
    'wall-1':  { place: 'ox, oy + row, oz - col', view: 'ox - 20, oy + 20, oz - col', note: 'Wall along Z, seen from the west side.' },
    'wall-2':  { place: 'ox, oy + row, oz + col', view: 'ox + 20, oy + 20, oz + col', note: 'Wall along Z, seen from the east side.' },
    'wall-3':  { place: 'ox - col, oy + row, oz', view: 'ox - col, oy + 20, oz + 20', note: 'Wall along X, seen from the south side.' },
    'wall-4':  { place: 'ox + col, oy + row, oz', view: 'ox + col, oy + 20, oz - 20', note: 'Wall along X, seen from the north side.' },
    'floor-1': { place: 'ox + row, oy, oz - col', view: 'ox + row, oy + 20, oz - col', note: 'Flat on the ground, top of the picture points east.' },
    'floor-2': { place: 'ox - row, oy, oz + col', view: 'ox - row, oy + 20, oz + col', note: 'Flat on the ground, top of the picture points west.' },
    'floor-3': { place: 'ox - col, oy, oz - row', view: 'ox - col, oy + 20, oz - row', note: 'Flat on the ground, top of the picture points north.' },
    'floor-4': { place: 'ox + col, oy, oz + row', view: 'ox + col, oy + 20, oz + row', note: 'Flat on the ground, top of the picture points south.' }
  };

  /**
   * <summary>Script Lua dựng tranh. Điểm ảnh lưu theo cột, hàng dưới cùng trước, 2 chữ số hex mỗi điểm (00 = trống, còn lại = màu + 1).</summary>
   */
  function buildLua(idx, w, h, o){
    var face = FACES[o.plane + '-' + o.dir], hex = [], count = 0, col, row;
    for (col = 0; col < w; col++) for (row = 0; row < h; row++) {
      var v = idx[(h - 1 - row) * w + col];
      if (v === EMPTY) hex.push('00'); else { hex.push((v + 1 < 16 ? '0' : '') + (v + 1).toString(16)); count++; }
    }
    var lines = [];
    for (var i = 0; i < hex.length; i += 128) lines.push(hex.slice(i, i + 128).join(''));
    return [
      '--[[',
      '  Pixel art ' + w + ' x ' + h + ' (' + count + ' blocks), made with Everlyn Studio > Tools > Image to pixel art.',
      '  How to use:',
      '    1. Enter the map as the host: you get Strange Stone (' + MARKER + ') and a jetpack in your hotbar.',
      '    2. Place one Strange Stone where the bottom-left corner of the picture should be.',
      '    3. Click that stone to start. You are moved next to each part while it is built.',
      '  Orientation: ' + face.note,
      ']]',
      '',
      'local BLOCK_BASE  = ' + o.family + '  -- first block of the color family (16 ids x 16 colors)',
      'local W, H        = ' + w + ', ' + h,
      'local CHUNK       = ' + o.chunk + '  -- chunk size (blocks)',
      'local SPEED       = ' + o.speed + '  -- blocks placed per tick',
      'local CHUNK_DELAY = ' + o.delay + '  -- ticks to wait at each chunk before placing',
      'local MARKER_ID   = ' + MARKER + '  -- block that marks the start position',
      'local JETPACK_ID  = 12253',
      'local TEXT_ID     = 1001  -- id of the floating hint text',
      '',
      '-- Palette: [color] = {block data (0..15), offset from BLOCK_BASE (0..15)}',
      'local PALETTE = {' + LUA_PALETTE + '}',
      '',
      'local PIXELS = [[',
      lines.join('\n'),
      ']]',
      'PIXELS = string.gsub(PIXELS, "%s", "")',
      '',
      '-- Split the picture into chunks: {col, row, {{col, row, color}, ...}}',
      'local chunks, total = {}, 0',
      'for cx = 0, W - 1, CHUNK do',
      '    for cy = 0, H - 1, CHUNK do',
      '        local list = {}',
      '        for row = cy, math.min(cy + CHUNK, H) - 1 do',
      '            for col = cx, math.min(cx + CHUNK, W) - 1 do',
      '                local p = (col * H + row) * 2 + 1',
      '                local color = tonumber(string.sub(PIXELS, p, p + 1), 16)',
      '                if color and color > 0 then list[#list + 1] = {col, row, color} end',
      '            end',
      '        end',
      '        if #list > 0 then',
      '            chunks[#chunks + 1] = {cx + math.floor(CHUNK / 2), cy, list}',
      '            total = total + #list',
      '        end',
      '    end',
      'end',
      'PIXELS = nil',
      '',
      'local markerPos = nil',
      'local job = {running = false}',
      '',
      'local function placePixel(col, row, color)',
      '    local ox, oy, oz = job.ox, job.oy, job.oz',
      '    local pal = PALETTE[color]',
      '    Block:setBlockAll(' + face.place + ', BLOCK_BASE + pal[2], pal[1])',
      'end',
      '',
      'local function moveBuilderTo(chunk)',
      '    local ox, oy, oz = job.ox, job.oy, job.oz',
      '    local ' + (/\brow\b/.test(face.view) ? 'col, row = chunk[1], chunk[2]' : 'col = chunk[1]'),
      '    Player:setPosition(job.builder, ' + face.view + ')',
      'end',
      '',
      'local function finish()',
      '    job.running = false',
      '    Player:setActionAttrState(job.builder, PLAYERATTR.ENABLE_MOVE, true)',
      '    Chat:sendSystemMsg("Pixel art finished: " .. job.placed .. " blocks.", 0)',
      '    Player:notifyGameInfo2Self(job.builder, "Pixel art finished!")',
      'end',
      '',
      '-- Every tick: place up to SPEED blocks of the current chunk',
      'local function onTick()',
      '    if not job.running then return end',
      '    if job.wait > 0 then job.wait = job.wait - 1 return end',
      '    local chunk = chunks[job.chunk]',
      '    if not chunk then finish() return end',
      '    if not job.arrived then',
      '        moveBuilderTo(chunk)',
      '        job.arrived = true',
      '        job.wait = CHUNK_DELAY',
      '        return',
      '    end',
      '    local list = chunk[3]',
      '    for _ = 1, SPEED do',
      '        local px = list[job.i]',
      '        if not px then',
      '            job.chunk, job.i, job.arrived = job.chunk + 1, 1, false',
      '            local pct = math.floor(job.placed * 100 / total)',
      '            if pct < 100 and pct >= job.lastPct + 10 then',
      '                job.lastPct = pct - pct % 10',
      '                Chat:sendSystemMsg("Building pixel art... " .. pct .. "%", 0)',
      '            end',
      '            return',
      '        end',
      '        placePixel(px[1], px[2], px[3])',
      '        job.i = job.i + 1',
      '        job.placed = job.placed + 1',
      '    end',
      'end',
      '',
      '-- The host gets the marker block and a jetpack',
      'local function onEnter(e)',
      '    local code, host = Player:getHostUin()',
      '    if code == ErrorCode.OK and e.eventobjid == host then',
      '        Backpack:setGridItem(host, SHORTCUT_START_INDEX, MARKER_ID, 20, -1)',
      '        Backpack:setGridItem(host, SHORTCUT_START_INDEX + 1, JETPACK_ID, 1, -1)',
      '        Chat:sendSystemMsg("#RPlace the #BStrange Stone#R from your hotbar: the picture starts at that block.", host)',
      '    end',
      'end',
      '',
      '-- A marker was placed: show a hint above it',
      'local function onBlockAdd(e)',
      '    if e.blockid ~= MARKER_ID or job.running then return end',
      '    markerPos = {x = e.x, y = e.y, z = e.z}',
      '    local info = Graphics:makeGraphicsText("Click this block to build the picture", 16, 0, TEXT_ID, 1)',
      '    Graphics:createGraphicsTxtByPos(e.x, e.y + 1, e.z, info, 0, 0)',
      'end',
      '',
      '-- Clicking the marker starts the build there',
      'local function onClickBlock(e)',
      '    if e.blockid ~= MARKER_ID or job.running or total == 0 then return end',
      '    Block:destroyBlock(e.x, e.y, e.z, false)',
      '    if markerPos then',
      '        Graphics:removeGraphicsByPos(markerPos.x, markerPos.y + 1, markerPos.z, TEXT_ID, GRAPHICS.GRAPHICS_HORNBOOK)',
      '        markerPos = nil',
      '    end',
      '    job = {running = true, builder = e.eventobjid, ox = e.x, oy = e.y, oz = e.z, chunk = 1, i = 1, wait = 0, arrived = false, placed = 0, lastPct = 0}',
      '    Player:setActionAttrState(job.builder, PLAYERATTR.ENABLE_MOVE, false)',
      '    Player:notifyGameInfo2Self(job.builder, "Building pixel art (" .. total .. " blocks), please wait...")',
      'end',
      '',
      'ScriptSupportEvent:registerEvent("Game.AnyPlayer.EnterGame", onEnter)',
      'ScriptSupportEvent:registerEvent("Game.RunTime", onTick)',
      'ScriptSupportEvent:registerEvent("Block.Add", onBlockAdd)',
      'ScriptSupportEvent:registerEvent("Player.ClickBlock", onClickBlock)',
      ''
    ].join('\n');
  }
  //#endregion

  //#region [State] Tùy chọn (nhớ giữa các lần mở) + ảnh đang dùng (chỉ trong bộ nhớ)
  var DEF = { w: 64, h: 48, lock: true, plane: 'wall', dir: '1', family: 667, chunk: 20, speed: 100, delay: 10, dither: false, bg: -1, show: 'both', zoom: 0, group: 'Triggers', name: 'pixel-art.lua', more: false };
  var opt = Object.assign({}, DEF, S.prefs.get('pixelArt', {}));
  var img = null, imgName = '', ratio = 1, result = null, lua = '', root = null, timer = null;
  function remember(){ S.prefs.set('pixelArt', opt); }
  //#endregion

  //#region [View] Giao diện của tab
  function seg(name, items){
    return '<div class="pa-seg" data-seg="' + name + '">' + items.map(function(it){
      return '<button type="button" data-v="' + it[0] + '"' + (String(opt[name]) === it[0] ? ' class="on"' : '') + '>' + esc(t(it[1])) + '</button>';
    }).join('') + '</div>';
  }
  function num(key, label, min, max){
    return '<label class="pa-row"><span>' + esc(t(label)) + '</span><span class="field"><input type="number" data-k="' + key + '" min="' + min + '" max="' + max + '" value="' + opt[key] + '"></span></label>';
  }
  function check(key, label){
    return '<label class="pa-chk"><input type="checkbox" data-k="' + key + '"' + (opt[key] ? ' checked' : '') + '> <span>' + esc(t(label)) + '</span></label>';
  }

  /** <summary>Vẽ lại toàn bộ tab (lần đầu, đổi ngôn ngữ). Ảnh và kết quả giữ nguyên.</summary> */
  function render(){
    if (!root) return;
    var fam = FAMILIES.map(function(f){ return '<option value="' + f.id + '"' + (f.id === +opt.family ? ' selected' : '') + '>' + esc(t(f.name)) + ' (' + f.id + ')</option>'; }).join('');
    root.innerHTML =
      '<div class="pa-body">' +
        '<aside class="pa-opts">' +
          '<section><h4><i class="fa-regular fa-image"></i> ' + esc(t('Image')) + '</h4>' +
            '<button type="button" class="pa-img" data-act="pick"><span class="pa-thumb"></span><span class="pa-imgtx"><b></b><small></small></span></button>' +
            check('dither', 'Dithering (smoother gradients)') +
            '<div class="pa-row"><span>' + esc(t('Background for transparent pixels')) + '</span><button type="button" class="pa-sw" data-act="bg"><i></i></button></div>' +
          '</section>' +
          '<section><h4><i class="fa-solid fa-up-right-and-down-left-from-center"></i> ' + esc(t('Size')) + '</h4>' +
            num('w', 'Width (blocks)', 1, 1024) + num('h', 'Height (blocks)', 1, 1024) + check('lock', 'Keep aspect ratio') +
          '</section>' +
          '<section><h4><i class="fa-regular fa-compass"></i> ' + esc(t('Orientation')) + '</h4>' +
            seg('plane', [['wall', 'Wall'], ['floor', 'Floor']]) +
            seg('dir', [['1', 'East'], ['2', 'West'], ['3', 'South'], ['4', 'North']]) +
            '<p class="pa-hint" data-note></p>' +
          '</section>' +
          '<section><h4><i class="fa-solid fa-cube"></i> ' + esc(t('Blocks')) + '</h4>' +
            '<label class="pa-row"><span>' + esc(t('Block type')) + '</span><span class="field pa-wide"><select data-k="family">' + fam + '</select></span></label>' +
            '<button type="button" class="pa-more" data-act="more"><i class="fa-solid fa-chevron-right"></i> <span></span></button>' +
            '<div class="pa-speed"' + (opt.more ? '' : ' hidden') + '>' +
              num('chunk', 'Chunk size', 4, 64) + num('speed', 'Blocks per tick', 1, 2000) + num('delay', 'Pause per chunk (ticks)', 0, 200) +
              '<p class="pa-hint">' + esc(t('The builder is moved next to each chunk so the area is loaded, then waits the pause before placing. 20 ticks = 1 second.')) + '</p>' +
            '</div>' +
          '</section>' +
        '</aside>' +
        '<section class="pa-view">' +
          '<div class="pa-vbar">' + seg('show', [['src', 'Original'], ['dst', 'Result'], ['both', 'Side by side']]) + '<span class="pa-gap"></span><span class="pa-stats"></span></div>' +
          '<div class="pa-stage">' +
            '<div class="pa-pane" data-pane="src"><span class="pa-lab">' + esc(t('Original')) + '</span><div class="pa-canvas"><img alt=""></div></div>' +
            '<div class="pa-pane" data-pane="dst"><span class="pa-lab">' + esc(t('In-game result ({0} colors)', PALETTE.length)) + '</span><div class="pa-canvas"><canvas></canvas></div>' +
              '<div class="pa-zoom"><button type="button" class="icon-btn" data-act="zoom-" title="' + esc(t('Zoom out')) + '"><i class="fa-solid fa-minus"></i></button><button type="button" class="icon-btn" data-act="zoom+" title="' + esc(t('Zoom in')) + '"><i class="fa-solid fa-plus"></i></button></div></div>' +
            '<div class="pa-drop"><i class="fa-regular fa-image"></i><b>' + esc(t('Drop an image here')) + '</b><span>' + esc(t('or click to choose a file, or paste with Ctrl+V')) + '</span></div>' +
          '</div>' +
        '</section>' +
      '</div>' +
      '<footer class="pa-foot">' +
        '<button type="button" class="pa-dest" data-act="dest" title="' + esc(t('Where to save the script')) + '"><i class="fa-regular fa-folder"></i> <span></span></button>' +
        '<span class="field pa-name"><input data-k="name" spellcheck="false" aria-label="' + esc(t('File name')) + '"></span>' +
        '<button type="button" class="btn btn-primary" data-act="save"><i class="fa-regular fa-floppy-disk"></i> ' + esc(t('Save to project')) + '</button>' +
        '<span class="pa-gap"></span>' +
        '<button type="button" class="btn" data-act="copy"><i class="fa-regular fa-copy"></i> ' + esc(t('Copy script')) + '</button>' +
        '<button type="button" class="btn" data-act="download"><i class="fa-solid fa-download"></i> ' + esc(t('Download .lua')) + '</button>' +
      '</footer>' +
      '<input type="file" accept="image/*" hidden>';
    root.querySelector('[data-k=name]').value = opt.name;
    sync();
    draw();
  }

  /** <summary>Cập nhật phần nhỏ theo tùy chọn: ghi chú hướng, nút tốc độ, ô màu nền, nơi lưu, chế độ xem.</summary> */
  function sync(){
    var q = function(s){ return root.querySelector(s); };
    q('[data-note]').textContent = t(FACES[opt.plane + '-' + opt.dir].note);
    q('.pa-more span').textContent = t('Build speed (chunk {0}, {1} blocks/tick, pause {2})', opt.chunk, opt.speed, opt.delay);
    q('.pa-more').classList.toggle('open', !!opt.more);
    q('.pa-speed').hidden = !opt.more;
    var bg = opt.bg >= 0 && PALETTE[opt.bg];
    q('.pa-sw i').style.background = bg ? 'rgb(' + bg + ')' : '';
    q('.pa-sw').title = bg ? 'rgb(' + bg + ')' : t('None: transparent pixels stay empty');
    var ws = E.workspace(), single = !ws || ws.single;
    q('.pa-dest span').innerHTML = esc(t('Creative Tools')) + ' › <b>' + esc(opt.group) + '</b>';
    q('[data-act=save]').disabled = single || !lua;
    q('[data-act=save]').title = single ? t('Open a project folder to save scripts into it.') : '';
    q('[data-act=copy]').disabled = q('[data-act=download]').disabled = !lua;
    root.classList.toggle('has-img', !!img);
    root.dataset.show = opt.show;
    root.querySelectorAll('.pa-seg').forEach(function(s){
      s.querySelectorAll('button').forEach(function(b){ b.classList.toggle('on', String(opt[s.dataset.seg]) === b.dataset.v); });
    });
    var im = q('.pa-img');
    im.querySelector('b').textContent = img ? imgName : t('Choose an image…');
    im.querySelector('small').textContent = img ? img.naturalWidth + ' × ' + img.naturalHeight + ' · ' + t('drop or paste to replace') : t('PNG, JPG, GIF or WebP');
    im.querySelector('.pa-thumb').style.backgroundImage = img ? 'url("' + img.src + '")' : '';
  }

  /** <summary>Vẽ ảnh gốc + kết quả + thống kê (không tính lại).</summary> */
  function draw(){
    if (!root) return;
    var src = root.querySelector('[data-pane=src] img'), cv = root.querySelector('[data-pane=dst] canvas'), st = root.querySelector('.pa-stats');
    if (img) src.src = img.src;
    if (!result) { st.innerHTML = ''; return; }
    var w = result.w, h = result.h;
    cv.width = w; cv.height = h;
    var c = cv.getContext('2d'), im = c.createImageData(w, h);
    for (var i = 0; i < w * h; i++) {
      if (result.idx[i] === EMPTY) continue;
      var p = PALETTE[result.idx[i]];
      im.data[i * 4] = p[0]; im.data[i * 4 + 1] = p[1]; im.data[i * 4 + 2] = p[2]; im.data[i * 4 + 3] = 255;
    }
    c.putImageData(im, 0, 0);
    fit();
    var secs = Math.ceil(result.blocks / opt.speed / 20 + Math.ceil(w / opt.chunk) * Math.ceil(h / opt.chunk) * (opt.delay + 1) / 20);
    st.innerHTML = '<span class="pa-chip">' + t('<b>{0} × {1}</b> blocks', w, h) + '</span>' +
      '<span class="pa-chip">' + t('<b>{0}</b> to place', result.blocks.toLocaleString()) + '</span>' +
      '<span class="pa-chip">' + t('≈ <b>{0}</b> in game', secs < 60 ? t('{0} s', secs) : t('{0} min', Math.ceil(secs / 60))) + '</span>';
  }

  /** <summary>Kích thước hiển thị: vừa khung (zoom 0) rồi nhân theo nấc zoom; điểm ảnh giữ sắc nét.</summary> */
  function fit(){
    if (!root || !result) return;
    var pane = root.querySelector('[data-pane=dst] .pa-canvas'), cv = pane.querySelector('canvas'), src = root.querySelector('[data-pane=src] img');
    var bw = Math.max(40, pane.clientWidth - 24), bh = Math.max(40, pane.clientHeight - 24);
    var s = Math.min(bw / result.w, bh / result.h) * Math.pow(1.5, opt.zoom);
    cv.style.width = Math.round(result.w * s) + 'px'; cv.style.height = Math.round(result.h * s) + 'px';
    var sp = root.querySelector('[data-pane=src] .pa-canvas'), s2 = Math.min(Math.max(40, sp.clientWidth - 24) / result.w, Math.max(40, sp.clientHeight - 24) / result.h) * Math.pow(1.5, opt.zoom);
    src.style.width = Math.round(result.w * s2) + 'px'; src.style.height = Math.round(result.h * s2) + 'px';
  }

  /** <summary>Tính lại kết quả + script (hẹn 120 ms để gõ số không bị giật).</summary> */
  function convert(){
    clearTimeout(timer);
    timer = setTimeout(function(){
      if (!img) return;
      var w = clamp(opt.w, 1, 1024), h = clamp(opt.h, 1, 1024);
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var x = c.getContext('2d', { willReadFrequently: true });
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, 0, w, h);
      var idx = quantize(x.getImageData(0, 0, w, h).data, w, h, opt.dither, opt.bg >= 0 ? PALETTE[opt.bg] : null), blocks = 0;
      for (var i = 0; i < idx.length; i++) if (idx[i] !== EMPTY) blocks++;
      result = { idx: idx, w: w, h: h, blocks: blocks };
      lua = buildLua(idx, w, h, { plane: opt.plane, dir: opt.dir, family: +opt.family, chunk: clamp(opt.chunk, 1, 64), speed: clamp(opt.speed, 1, 2000), delay: clamp(opt.delay, 0, 200) });
      if (root) { sync(); draw(); }
    }, 120);
  }
  function clamp(v, a, b){ v = parseInt(v, 10); return isNaN(v) ? a : Math.max(a, Math.min(b, v)); }
  //#endregion

  //#region [Input] Ảnh, tùy chọn, nút
  /** <summary>Nạp một tệp ảnh; kích thước mặc định: cao tối đa 128 khối, giữ tỉ lệ.</summary> */
  function loadFile(f){
    if (!f || !/^image\//.test(f.type)) { S.ui.toast('Please choose an image file.', 'err'); return; }
    var r = new FileReader();
    r.onload = function(){
      var im = new Image();
      im.onload = function(){
        img = im; imgName = f.name || t('Pasted image'); ratio = im.naturalWidth / im.naturalHeight;
        opt.h = Math.min(im.naturalHeight, 128); opt.w = Math.max(1, Math.round(opt.h * ratio));
        root.querySelector('[data-k=w]').value = opt.w; root.querySelector('[data-k=h]').value = opt.h;
        remember(); sync(); convert();
      };
      im.onerror = function(){ S.ui.toast('This image could not be read.', 'err'); };
      im.src = r.result;
    };
    r.readAsDataURL(f);
  }

  function onInput(e){
    var el = e.target, k = el.dataset && el.dataset.k;
    if (!k) return;
    if (el.type === 'checkbox') opt[k] = el.checked;
    else if (k === 'name') { opt.name = el.value.trim(); remember(); return; }
    else if (k === 'family') opt.family = +el.value;
    else opt[k] = el.value === '' ? '' : +el.value;
    if (opt.lock && img && (k === 'w' || k === 'h') && el.value !== '') {
      if (k === 'w') { opt.h = Math.max(1, Math.round(opt.w / ratio)); root.querySelector('[data-k=h]').value = opt.h; }
      else { opt.w = Math.max(1, Math.round(opt.h * ratio)); root.querySelector('[data-k=w]').value = opt.w; }
    }
    if (k === 'lock' && opt.lock && +opt.h) ratio = (+opt.w || 1) / (+opt.h || 1);
    remember(); sync(); convert();
  }

  /** <summary>Chọn màu nền cho điểm ảnh trong suốt (ô đầu = không có nền).</summary> */
  function pickBg(){
    var cells = '<button type="button" class="pa-pc none' + (opt.bg < 0 ? ' on' : '') + '" data-c="-1" title="' + esc(t('None: transparent pixels stay empty')) + '"></button>' +
      PALETTE.map(function(p, i){ return '<button type="button" class="pa-pc' + (i === opt.bg ? ' on' : '') + '" data-c="' + i + '" style="background:rgb(' + p + ')" title="rgb(' + p + ')"></button>'; }).join('');
    S.ui.dialog({ title: 'Background color', html: '<p class="pa-hint">' + esc(t('Transparent pixels are filled with this color.')) + '</p><div class="pa-pal">' + cells + '</div>', onOpen: function(d){
      d.querySelector('.pa-pal').onclick = function(e){
        var c = e.target.closest('[data-c]'); if (!c) return;
        opt.bg = +c.dataset.c; remember(); sync(); convert(); S.ui.closeDialog();
      };
    } });
  }

  /** <summary>Menu chọn nhóm trong Công cụ sáng tạo để lưu script (nhóm chưa có thì tạo khi lưu).</summary> */
  function pickGroup(btn){
    var ws = E.workspace(), seen = {};
    if (ws) Object.keys(ws.dirs).concat(Object.keys(ws.files)).forEach(function(p){ var m = /^creative\/([^/]+)\//.exec(p + '/'); if (m) seen[m[1]] = 1; });
    seen[DEF.group] = 1;
    var r = btn.getBoundingClientRect(), items = Object.keys(seen).sort().map(function(g){
      return { label: g, icon: g === opt.group ? 'fa-solid fa-check' : 'fa-regular fa-folder', run: function(){ opt.group = g; remember(); sync(); } };
    });
    S.ui.menu(r.left, r.top - 8 - 32 * items.length, items);
  }

  /** <summary>Ghi script vào creative/&lt;nhóm&gt;/&lt;tên&gt;.lua và mở bên cạnh. Tệp đã có thì hỏi ghi đè.</summary> */
  async function saveToProject(){
    var ws = E.workspace();
    if (!ws || ws.single || !lua) return;
    var name = (opt.name || DEF.name).replace(/[\\/:*?"<>|]/g, '').trim() || DEF.name;
    if (!/\.lua$/i.test(name)) name += '.lua';
    var p = 'creative/' + opt.group + '/' + name;
    if (p in ws.files && !await S.ui.confirm(t('Replace {0}?', name), t('{0} already exists in {1}. Its content will be replaced by the new script.', name, opt.group), 'Replace')) return;
    try {
      E.closePath(p, true); // tệp cũ đang mở: đóng (không hỏi) để mở lại với nội dung mới
      await ws.mkdir(W.parentOf(p));
      await ws.write(p, lua);
    } catch(e) { S.ui.toast(t('Could not save {0}: {1}', name, e.message), 'err'); return; }
    E.hooks.reveal(p);
    // Mở script ở nhóm bên cạnh để công cụ vẫn hiện; chỉ có một nhóm thì chia đôi sang phải
    var gs = E.groups(), here = gs.filter(function(g){ return g.active === PATH; })[0];
    var other = gs.filter(function(g){ return g !== here; })[0];
    if (other) await E.open(p, { group: other });
    else await E.openBeside(p);
    S.ui.toast(t('Saved {0} to {1}.', name, t('Creative Tools') + ' › ' + opt.group), 'ok');
  }

  function copy(){
    if (!lua) return;
    (navigator.clipboard ? navigator.clipboard.writeText(lua) : Promise.reject()).then(function(){ S.ui.toast('Script copied.', 'ok'); }, function(){ S.ui.toast('Could not copy. Use Download instead.', 'err'); });
  }
  function download(){
    if (!lua) return;
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lua], { type: 'text/plain' }));
    a.download = /\.lua$/i.test(opt.name) ? opt.name : (opt.name || 'pixel-art') + '.lua';
    a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1000);
  }

  function onClick(e){
    var b = e.target.closest('[data-act],[data-seg] button,.pa-drop');
    if (!b) return;
    if (b.classList.contains('pa-drop')) { root.querySelector('input[type=file]').click(); return; }
    var sg = b.closest('[data-seg]');
    if (sg) { opt[sg.dataset.seg] = b.dataset.v; remember(); sync(); if (sg.dataset.seg === 'show') fit(); else convert(); return; }
    switch (b.dataset.act) {
      case 'pick': root.querySelector('input[type=file]').click(); break;
      case 'bg': pickBg(); break;
      case 'more': opt.more = !opt.more; remember(); sync(); break;
      case 'zoom+': opt.zoom = Math.min(6, opt.zoom + 1); remember(); fit(); break;
      case 'zoom-': opt.zoom = Math.max(-3, opt.zoom - 1); remember(); fit(); break;
      case 'dest': pickGroup(b); break;
      case 'save': saveToProject(); break;
      case 'copy': copy(); break;
      case 'download': download(); break;
    }
  }

  /** <summary>Phần tử gốc của tab (tạo một lần, giữ ảnh khi đóng/mở lại tab).</summary> */
  function create(){
    root = document.createElement('div');
    root.className = 'pa';
    root.addEventListener('click', onClick);
    root.addEventListener('change', function(e){
      if (e.target.type === 'file') { loadFile(e.target.files[0]); e.target.value = ''; return; }
      onInput(e);
    });
    root.addEventListener('input', function(e){ if (e.target.type === 'number' || e.target.dataset.k === 'name') onInput(e); });
    root.addEventListener('dragover', function(e){ if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, 'Files') >= 0) { e.preventDefault(); root.classList.add('over'); } });
    root.addEventListener('dragleave', function(e){ if (!root.contains(e.relatedTarget)) root.classList.remove('over'); });
    root.addEventListener('drop', function(e){ if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); root.classList.remove('over'); loadFile(e.dataTransfer.files[0]); } });
    root.addEventListener('paste', function(e){ var f = [].slice.call((e.clipboardData && e.clipboardData.files) || [])[0]; if (f) { e.preventDefault(); loadFile(f); } });
    new ResizeObserver(function(){ fit(); }).observe(root);
    render();
    return root;
  }
  //#endregion

  //#region [Public]
  E.registerView(PATH, { title: function(){ return t('Image to pixel art'); }, icon: 'fa-regular fa-image', create: create, onShow: function(){ if (root) sync(); } });
  S.i18n.on(function(){ if (root) render(); });

  S.pixelArt = {
    /** <summary>Mở công cụ trong nhóm editor đang chọn (đã mở thì chuyển tới).</summary> */
    open: function(){ E.open(PATH); },
    /** <summary>Dùng cho kiểm thử: script của ảnh hiện tại.</summary> */
    script: function(){ return lua; },
    buildLua: buildLua, quantize: quantize
  };
  //#endregion
})(window.Studio = window.Studio || {});
