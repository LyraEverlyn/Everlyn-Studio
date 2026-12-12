/**
 * <summary>
 * [Lua lib] Dữ liệu của ngôn ngữ Lua 5.1 trong sandbox Mini World (không gồm API Mini World và ID):
 * từ khóa, snippet, hàm toàn cục và thư viện chuẩn còn dùng được (string, table, math, coroutine, os, debug).
 * Danh sách hàm lấy theo mục "lua" của mini-world-api.json (hàm bị engine chặn như require, loadstring, io... không có).
 * Mọi mô tả có hai bản: en (tiếng Anh) và vi (tiếng Việt); người dùng chọn trong Editor settings › Suggestion docs.
 * Chữ ký viết dạng "tên(a:kiểu, b?:kiểu, ...?:any) -> kiểu trả về" và được đổi thành kiểu hàm khi nạp (S.luaTypes).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Keywords]
  /** <summary>Từ khóa Lua 5.1 và mô tả ngắn.</summary> */
  var KEYWORDS = {
    'and': ['Logical and: returns the first value if it is false/nil, otherwise the second.', 'Và logic: trả về vế đầu nếu nó là false/nil, ngược lại trả về vế sau.'],
    'break': ['Leaves the innermost loop.', 'Thoát khỏi vòng lặp trong cùng.'],
    'do': ['Starts a block (do ... end) or the body of a loop.', 'Mở một khối (do ... end) hoặc thân vòng lặp.'],
    'else': ['The branch that runs when no condition above is true.', 'Nhánh chạy khi không điều kiện nào phía trên đúng.'],
    'elseif': ['Another condition, checked when the ones above are false.', 'Điều kiện tiếp theo, chỉ xét khi các điều kiện phía trên sai.'],
    'end': ['Closes a function, if, loop or do block.', 'Đóng function, if, vòng lặp hoặc khối do.'],
    'false': ['The boolean value false.', 'Giá trị boolean sai.'],
    'for': ['Loop: numeric (for i = 1, n do) or generic (for k, v in pairs(t) do).', 'Vòng lặp: theo số (for i = 1, n do) hoặc duyệt (for k, v in pairs(t) do).'],
    'function': ['Defines a function.', 'Khai báo một hàm.'],
    'if': ['Runs a block when a condition is true.', 'Chạy khối lệnh khi điều kiện đúng.'],
    'in': ['Separates the loop variables from the iterator in a generic for.', 'Ngăn biến lặp và bộ lặp trong vòng for duyệt.'],
    'local': ['Declares a variable or function visible only in the current block.', 'Khai báo biến hoặc hàm chỉ thấy được trong khối hiện tại.'],
    'nil': ['The "no value" value.', 'Giá trị "không có gì".'],
    'not': ['Logical not: true when the value is false or nil.', 'Phủ định: true khi giá trị là false hoặc nil.'],
    'or': ['Logical or: returns the first value if it is not false/nil, otherwise the second.', 'Hoặc logic: trả về vế đầu nếu nó khác false/nil, ngược lại trả về vế sau.'],
    'repeat': ['Loop that runs at least once: repeat ... until condition.', 'Vòng lặp chạy ít nhất một lần: repeat ... until điều kiện.'],
    'return': ['Returns values from a function (must be the last statement of a block).', 'Trả giá trị khỏi hàm (phải là lệnh cuối của khối).'],
    'then': ['Ends the condition of an if/elseif.', 'Kết thúc điều kiện của if/elseif.'],
    'true': ['The boolean value true.', 'Giá trị boolean đúng.'],
    'until': ['The condition that ends a repeat loop.', 'Điều kiện kết thúc vòng repeat.'],
    'while': ['Loop that runs while a condition is true.', 'Vòng lặp chạy khi điều kiện còn đúng.']
  };
  //#endregion

  //#region [Snippets]
  /** <summary>Snippet cú pháp Monaco ($1, ${1:tên}, $0 = vị trí con trỏ cuối).</summary> */
  var SNIPPETS = [
    { label: 'region', body: '--#region ${1:Name}\n$0\n--#endregion', doc: ['Foldable region (--#region / --#endregion)', 'Vùng thu gọn được (--#region / --#endregion)'] },
    { label: 'summary', body: '---${1:What the function does}\n---@param ${2:name} ${3:any} ${4:description}\n---@return ${5:any}', doc: ['Doc comment above a function (summary, @param, @return)', 'Chú thích mô tả trên hàm (summary, @param, @return)'] },
    { label: 'if', body: 'if ${1:condition} then\n\t$0\nend', doc: ['if ... then ... end', 'Khối if ... then ... end'] },
    { label: 'ifelse', body: 'if ${1:condition} then\n\t$2\nelse\n\t$0\nend', doc: ['if ... else ... end', 'Khối if ... else ... end'] },
    { label: 'elseif', body: 'elseif ${1:condition} then\n\t$0', doc: ['Another branch of an if', 'Thêm một nhánh cho if'] },
    { label: 'for', body: 'for ${1:i} = ${2:1}, ${3:10} do\n\t$0\nend', doc: ['Numeric for loop', 'Vòng for theo số'] },
    { label: 'forstep', body: 'for ${1:i} = ${2:10}, ${3:1}, ${4:-1} do\n\t$0\nend', doc: ['Numeric for loop with a step', 'Vòng for theo số có bước nhảy'] },
    { label: 'fori', body: 'for ${1:i}, ${2:v} in ipairs(${3:list}) do\n\t$0\nend', doc: ['Loop over an array with ipairs', 'Duyệt mảng bằng ipairs'] },
    { label: 'forp', body: 'for ${1:k}, ${2:v} in pairs(${3:t}) do\n\t$0\nend', doc: ['Loop over every key of a table with pairs', 'Duyệt mọi khóa của table bằng pairs'] },
    { label: 'while', body: 'while ${1:condition} do\n\t$0\nend', doc: ['while loop', 'Vòng lặp while'] },
    { label: 'repeat', body: 'repeat\n\t$0\nuntil ${1:condition}', doc: ['repeat ... until loop', 'Vòng lặp repeat ... until'] },
    { label: 'do', body: 'do\n\t$0\nend', doc: ['do ... end block (own local scope)', 'Khối do ... end (phạm vi local riêng)'] },
    { label: 'function', body: 'function ${1:name}(${2})\n\t$0\nend', doc: ['Global function', 'Hàm toàn cục'] },
    { label: 'lfunction', body: 'local function ${1:name}(${2})\n\t$0\nend', doc: ['Local function', 'Hàm cục bộ (local function)'] },
    { label: 'afunction', body: 'function(${1})\n\t$0\nend', doc: ['Anonymous function (callback)', 'Hàm không tên (callback)'] },
    { label: 'method', body: 'function ${1:Class}:${2:name}(${3})\n\t$0\nend', doc: ['Method of a table (self = the table)', 'Phương thức của table (self = chính table)'] },
    { label: 'local', body: 'local ${1:name} = ${0:value}', doc: ['Local variable', 'Biến cục bộ'] },
    { label: 'ltable', body: 'local ${1:name} = {\n\t$0\n}', doc: ['Local table', 'Table cục bộ'] },
    { label: 'return', body: 'return $0', doc: ['Return values', 'Trả giá trị'] },
    { label: 'pcall', body: 'local ${1:ok}, ${2:err} = pcall(function()\n\t$0\nend)\nif not ${1:ok} then\n\tprint(${2:err})\nend', doc: ['Run code safely and catch errors', 'Chạy code an toàn và bắt lỗi'] },
    { label: 'class', body: 'local ${1:Class} = {}\n${1:Class}.__index = ${1:Class}\n\nfunction ${1:Class}.new(${2})\n\tlocal self = setmetatable({}, ${1:Class})\n\t$0\n\treturn self\nend', doc: ['Class pattern with a metatable', 'Mẫu class dùng metatable'] },
    { label: 'module', body: '${1:Module} = ${1:Module} or {}\n\nfunction ${1:Module}.${2:name}(${3})\n\t$0\nend', doc: ['Global table shared by every script in the scope', 'Table toàn cục dùng chung cho mọi script cùng phạm vi'] }
  ];
  //#endregion

  //#region [Globals]
  /**
   * <summary>Hàm/biến toàn cục: [chữ ký, en, vi]. Biến (không phải hàm) viết "tên: kiểu".</summary>
   */
  var GLOBALS = [
    ['assert(v:any, message?:string) -> any...', 'Raises an error with message when v is false or nil; otherwise returns all its arguments.', 'Kiểm tra điều kiện; nếu v là false/nil thì báo lỗi với thông báo message, ngược lại trả về toàn bộ tham số.'],
    ['error(message:any, level?:number)', 'Raises an error and stops the running function (can be caught with pcall/xpcall).', 'Ném ra lỗi, dừng hàm đang chạy (có thể bắt bằng pcall/xpcall).'],
    ['ipairs(t:table) -> function, table, number', 'Iterator over the array part of t: indexes 1, 2, 3... until the first nil. Use in a for loop.', 'Tạo bộ lặp duyệt phần mảng của table theo chỉ số 1, 2, 3... cho đến phần tử nil đầu tiên. Dùng trong vòng for.'],
    ['next(table:table, index?:any) -> any, any', 'Returns the next key/value pair of the table; pass nil to get the first pair.', 'Lấy cặp khóa/giá trị kế tiếp trong table; truyền nil để lấy cặp đầu tiên.'],
    ['pairs(t:table) -> function, table, nil', 'Iterator over every key/value of t (in no fixed order).', 'Tạo bộ lặp duyệt toàn bộ khóa/giá trị của table (không theo thứ tự cố định).'],
    ['pcall(f:function, ...?:any) -> boolean, any...', 'Calls f in protected mode: an error inside does not stop the script. Returns false and the error message on failure.', 'Gọi hàm ở chế độ bảo vệ: lỗi bên trong không làm dừng script. Lỗi thì trả về false và thông báo lỗi.'],
    ['rawequal(v1:any, v2:any) -> boolean', 'Compares two values without calling the __eq metamethod.', 'So sánh bằng nhau mà không gọi metamethod __eq.'],
    ['rawget(table:table, index:any) -> any', 'Reads table[index] without calling the __index metamethod.', 'Đọc table[index] mà không gọi metamethod __index.'],
    ['select(index:number|string, ...?:any) -> any...', 'With a number: returns the arguments from position index. With "#": returns how many extra arguments there are.', 'Nếu index là số: trả về các tham số từ vị trí index trở đi. Nếu index là chuỗi "#": trả về số lượng tham số phụ.'],
    ['setmetatable(table:table, metatable:table|nil) -> table', 'Sets the metatable of table (nil removes it) and returns table.', 'Gán metatable cho table (nil để gỡ) và trả về chính table.'],
    ['getmetatable(object:any) -> table|nil', 'Returns the metatable of object (or its __metatable field).', 'Lấy metatable của đối tượng (hoặc trường __metatable nếu có).'],
    ['tonumber(e:any, base?:number) -> number|nil', 'Converts a value to a number; nil if it cannot be converted.', 'Chuyển giá trị sang số; trả về nil nếu không chuyển được.'],
    ['tostring(e:any) -> string', 'Converts any value to a string (uses __tostring when present).', 'Chuyển giá trị bất kỳ sang chuỗi (dùng __tostring nếu có).'],
    ['type(v:any) -> string', 'Name of the type: "nil", "number", "string", "boolean", "table", "function", "thread", "userdata".', 'Trả về tên kiểu dữ liệu: "nil", "number", "string", "boolean", "table", "function", "thread", "userdata".'],
    ['_G: table', 'The table of all global variables of this scope. _G.x and _G["x"] are the same as the global x. In Mini World, Creative Tools and each UI have their own _G, so they still cannot see each other.', 'Bảng chứa mọi biến toàn cục của phạm vi này. _G.x và _G["x"] chính là biến toàn cục x. Trong Mini World, Công cụ sáng tạo và mỗi UI có _G riêng nên vẫn không thấy nhau.'],
    ['_VERSION: string', 'Global variable with the running Lua version ("Lua 5.1").', 'Biến toàn cục chứa phiên bản Lua đang chạy ("Lua 5.1").'],
    ['xpcall(f:function, err:function) -> boolean, any...', 'Like pcall, but err handles the error. Lua 5.1: f cannot receive arguments.', 'Giống pcall nhưng dùng hàm err để xử lý lỗi. Lua 5.1: không truyền được tham số cho f.'],
    ['unpack(list:table, i?:number, j?:number) -> any...', 'Returns the elements of list from i to j as separate values.', 'Trả về các phần tử của table từ i đến j dưới dạng nhiều giá trị.'],
    ['print(...?:any)', 'Prints the values to the log (tostring on each one).', 'In các giá trị ra log (dùng tostring cho từng giá trị).']
  ];
  //#endregion

  //#region [Libraries]
  /** <summary>Thư viện chuẩn: tên thư viện → [mô tả en, vi, danh sách [chữ ký, en, vi]].</summary> */
  var LIBS = {
    string: ['String functions. Also callable as methods on any string: s:upper().', 'Các hàm xử lý chuỗi. Cũng gọi được như phương thức trên mọi chuỗi: s:upper().', [
      ['byte(s:string, i?:number, j?:number) -> number...', 'Numeric codes of the characters from i to j.', 'Lấy mã số của các ký tự từ vị trí i đến j.'],
      ['char(...:number) -> string', 'Builds a string from character codes.', 'Tạo chuỗi từ các mã số ký tự.'],
      ['find(s:string, pattern:string, init?:number, plain?:boolean) -> number|nil, number, string...', 'Finds pattern in s; returns start and end positions (and captures).', 'Tìm mẫu (pattern) trong chuỗi; trả về vị trí đầu, cuối (và phần bắt được).'],
      ['format(formatstring:string, ...?:any) -> string', 'Formats values printf-style (%d, %s, %f, %q, %x...).', 'Định dạng chuỗi kiểu printf (%d, %s, %f, %q, %x...).'],
      ['gmatch(s:string, pattern:string) -> function', 'Iterator returning each match of pattern in turn.', 'Tạo bộ lặp trả về lần lượt từng kết quả khớp pattern.'],
      ['gsub(s:string, pattern:string, repl:string|table|function, n?:number) -> string, number', 'Replaces matches of pattern with repl; returns the new string and the number of replacements.', 'Thay thế các đoạn khớp pattern bằng repl; trả về chuỗi mới và số lần thay.'],
      ['len(s:string) -> number', 'Length of the string in bytes.', 'Độ dài chuỗi (số byte).'],
      ['lower(s:string) -> string', 'Lowercase copy of the string.', 'Chuyển chuỗi sang chữ thường.'],
      ['match(s:string, pattern:string, init?:number) -> string...|nil', 'First match of pattern (or its captures).', 'Lấy phần khớp pattern đầu tiên (hoặc các phần bắt được).'],
      ['rep(s:string, n:number) -> string', 'The string repeated n times.', 'Lặp lại chuỗi n lần.'],
      ['reverse(s:string) -> string', 'The string reversed.', 'Đảo ngược chuỗi.'],
      ['sub(s:string, i:number, j?:number) -> string', 'Substring from i to j (negative counts from the end).', 'Cắt chuỗi con từ i đến j (số âm tính từ cuối).'],
      ['upper(s:string) -> string', 'Uppercase copy of the string.', 'Chuyển chuỗi sang chữ hoa.']
    ]],
    table: ['Functions for arrays and tables.', 'Các hàm xử lý mảng và table.', [
      ['concat(list:table, sep?:string, i?:number, j?:number) -> string', 'Joins the array elements into one string.', 'Nối các phần tử mảng thành chuỗi.'],
      ['insert(list:table, pos?:number, value:any)', 'Inserts value at the end of the array, or at position pos.', 'Chèn phần tử vào mảng (cuối mảng, hoặc tại vị trí pos).'],
      ['maxn(list:table) -> number', 'Largest positive numeric index (Lua 5.1 only).', 'Trả về chỉ số số dương lớn nhất trong table (chỉ có ở Lua 5.1).'],
      ['remove(list:table, pos?:number) -> any', 'Removes the element at pos (default: the last one) and returns it.', 'Xóa phần tử tại pos (mặc định phần tử cuối) và trả về nó.'],
      ['sort(list:table, comp?:function) ', 'Sorts the array in place; comp(a, b) returns true when a comes first.', 'Sắp xếp mảng tại chỗ; comp(a, b) trả về true nếu a đứng trước b.']
    ]],
    math: ['Math functions (angles in radians).', 'Các hàm toán học (góc tính bằng radian).', [
      ['abs(x:number) -> number', 'Absolute value.', 'Giá trị tuyệt đối.'],
      ['acos(x:number) -> number', 'Arc cosine (radians).', 'Arccos (radian).'],
      ['asin(x:number) -> number', 'Arc sine (radians).', 'Arcsin (radian).'],
      ['atan(x:number) -> number', 'Arc tangent (radians).', 'Arctan (radian).'],
      ['atan2(y:number, x:number) -> number', 'Arc tangent of y/x using the signs to get the right quadrant (radians).', 'Arctan của y/x, xét dấu để ra đúng góc phần tư (radian).'],
      ['ceil(x:number) -> number', 'Rounds up to an integer.', 'Làm tròn lên số nguyên.'],
      ['cos(x:number) -> number', 'Cosine (x in radians).', 'Cos (x tính bằng radian).'],
      ['cosh(x:number) -> number', 'Hyperbolic cosine.', 'Cos hyperbolic.'],
      ['deg(x:number) -> number', 'Radians to degrees.', 'Đổi radian sang độ.'],
      ['exp(x:number) -> number', 'e to the power x.', 'e mũ x.'],
      ['floor(x:number) -> number', 'Rounds down to an integer.', 'Làm tròn xuống số nguyên.'],
      ['fmod(x:number, y:number) -> number', 'Remainder of x/y (quotient rounded toward zero).', 'Phần dư của x/y (làm tròn thương về 0).'],
      ['frexp(x:number) -> number, number', 'Splits x into m and e where x = m * 2^e.', 'Tách x = m * 2^e.'],
      ['ldexp(m:number, e:number) -> number', 'Computes m * 2^e.', 'Tính m * 2^e.'],
      ['log(x:number) -> number', 'Natural logarithm (Lua 5.1 has no base argument).', 'Logarit tự nhiên (Lua 5.1 không có tham số cơ số).'],
      ['log10(x:number) -> number', 'Base-10 logarithm.', 'Logarit cơ số 10.'],
      ['max(x:number, ...?:number) -> number', 'Largest of the numbers.', 'Giá trị lớn nhất trong các số.'],
      ['min(x:number, ...?:number) -> number', 'Smallest of the numbers.', 'Giá trị nhỏ nhất trong các số.'],
      ['modf(x:number) -> number, number', 'Integer part and fractional part of x.', 'Tách phần nguyên và phần thập phân.'],
      ['pi: number', 'The constant π (a value, not a function).', 'Hằng số π (là giá trị, không phải hàm).'],
      ['pow(x:number, y:number) -> number', 'x to the power y.', 'x mũ y.'],
      ['rad(x:number) -> number', 'Degrees to radians.', 'Đổi độ sang radian.'],
      ['random(m?:number, n?:number) -> number', 'No argument: real number in [0,1). One argument m: integer in [1,m]. Two: integer in [m,n].', 'Không tham số: số thực ngẫu nhiên [0,1). Một tham số m: số nguyên [1,m]. Hai tham số: số nguyên [m,n].'],
      ['randomseed(x:number)', 'Sets the seed of the random generator.', 'Đặt hạt giống cho bộ sinh số ngẫu nhiên.'],
      ['sin(x:number) -> number', 'Sine (radians).', 'Sin (radian).'],
      ['sinh(x:number) -> number', 'Hyperbolic sine.', 'Sin hyperbolic.'],
      ['sqrt(x:number) -> number', 'Square root.', 'Căn bậc hai.'],
      ['tan(x:number) -> number', 'Tangent (radians).', 'Tan (radian).'],
      ['tanh(x:number) -> number', 'Hyperbolic tangent.', 'Tan hyperbolic.']
    ]],
    coroutine: ['Coroutines: functions that can pause (yield) and continue later.', 'Coroutine: hàm có thể tạm dừng (yield) rồi chạy tiếp sau.', [
      ['create(f:function) -> thread', 'Creates a new coroutine from f.', 'Tạo coroutine mới từ hàm f.'],
      ['resume(co:thread, ...?:any) -> boolean, any...', 'Starts or continues co; the arguments are passed into it.', 'Chạy tiếp coroutine; các tham số được truyền vào coroutine.'],
      ['running() -> thread|nil', 'The running coroutine (Lua 5.1: nil on the main thread).', 'Trả về coroutine đang chạy (Lua 5.1: nil nếu đang ở luồng chính).'],
      ['status(co:thread) -> string', 'Status of co: "running", "suspended", "normal" or "dead".', 'Trạng thái coroutine: "running", "suspended", "normal", "dead".'],
      ['wrap(f:function) -> function', 'Creates a coroutine and returns a function that resumes it on each call (errors are raised).', 'Tạo coroutine và trả về hàm mà mỗi lần gọi sẽ resume nó (lỗi sẽ được ném ra).'],
      ['yield(...?:any) -> any...', 'Pauses the current coroutine and gives the values to resume.', 'Tạm dừng coroutine hiện tại, trả giá trị cho resume.']
    ]],
    os: ['Time functions (only time and date are available in Mini World).', 'Hàm thời gian (Mini World chỉ cho dùng time và date).', [
      ['time(t?:table) -> number', 'No argument: current time in seconds (Unix). With {year, month, day, hour, min, sec}: that moment in seconds.', 'Không tham số: thời điểm hiện tại (giây, Unix). Có table {year, month, day, hour, min, sec}: đổi sang số giây.'],
      ['date(format?:string, time?:number) -> string|table', 'Formats a time as a string, or a table when format is "*t" / "!*t".', 'Định dạng thời gian thành chuỗi, hoặc table nếu format là "*t" / "!*t".']
    ]],
    debug: ['Debugging helpers (only traceback is available in Mini World).', 'Hỗ trợ gỡ lỗi (Mini World chỉ cho dùng traceback).', [
      ['traceback(message?:string, level?:number) -> string', 'A string describing the call stack (stack trace).', 'Trả về chuỗi mô tả ngăn xếp lời gọi (stack trace), dùng khi gỡ lỗi.']
    ]]
  };
  //#endregion

  S.luaLib = { KEYWORDS: KEYWORDS, SNIPPETS: SNIPPETS, GLOBALS: GLOBALS, LIBS: LIBS };
})(window.Studio = window.Studio || {});
