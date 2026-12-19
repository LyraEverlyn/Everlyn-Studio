# Writing a tool for Everlyn Studio

A tool is a **small website** that Studio opens in its own tab. It is a folder with an `index.html`, its CSS, JS and images. You publish the folder from **Tool manager › Publish**, and accounts that are allowed can download it from **Browse**.

## Quick start

1. Press **Download template** above and unzip it.
2. Open `tool.json` and change `id` (a-z, 0-9 and `-`, 2–40 characters, must be unique on the market), `name` and `desc`.
3. Write your page in `index.html`, your logic in `js/app.js`.
4. In Studio, open **Tool manager › Publish › New tool**, choose the folder and press **Publish to market**.
5. To ship a fix, raise `version` in `tool.json` (for example `1.0.0` → `1.0.1`), then pick the tool under **On the market** and press **Publish update**. People see it in **Updates**.

## Recommended folder

| Path | What it is |
|---|---|
| `tool.json` | Id, version, names, template version |
| `index.html` | First page (full `<!DOCTYPE html>` page) |
| `css/base.css` | The tool's own base style: default colors, text, `.btn`, `.field`, check boxes |
| `css/style.css` | Layout and look of this tool, using the colors of `base.css` |
| `js/standalone.js` | Lets the tool run outside Studio (do not change) |
| `js/app.js` | All logic, one wrapped function |
| `lang/vi.json` | Vietnamese text of the tool |
| `icon.svg` / `icon.png` | Tool icon, picked up automatically |
| `README.md` / `README.vi.md` | Shown in the tool's **Overview** tab |
| `img/`, `data/` | Images and data files the page loads |

More pages are fine (`about.html`, `settings.html`): a link to them opens in the same tab.

## tool.json

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Unique id, never changes after the first publish |
| `version` | yes | `major.minor.patch`; every update must be higher |
| `template` | no | Template version the tool was made from (`1.1.0`) |
| `name` | yes | `{ "en": "…", "vi": "…" }`; one language is enough |
| `desc` | no | One line, same shape as `name` |
| `icon` | no | Font Awesome class (`fa-solid fa-flask`) or an image path; an `icon.*` file at the root wins over a class |
| `entry` | no | First page, default `index.html` |

The author is set by the server from your account. Who can download is chosen in the publish form (default **Everyone**).

## Limits

- At most **300 files** and about **5.5 MB** (images count about 1.3×).
- File names: letters, digits, space and `. _ - ( )`. Hidden files (`.git`, `.vscode`) and `node_modules` are skipped.
- No server: the page cannot call a backend of its own. Files are served from inside the package.

## A tool stands on its own

A tool is an independent website. It must work and look right **without Studio**: opened in any browser or in a live preview (VS Code Live Preview, Live Server). Studio only adds the theme colors and its APIs on top.

- **Bring all of your own style.** Link your fonts, Font Awesome and `css/base.css` in `index.html`; never count on styles that Studio adds.
- **Colors** are variables declared in `base.css` (`--page`, `--surface`, `--panel`, `--row`, `--line`, `--text`, `--muted`, `--faint`, `--lav`, `--sky`, `--rose`, `--gold`…). They are written as `:where(:root){…}`, so inside Studio the user's theme wins and the tool follows every theme; on its own it uses the defaults. Use these variables instead of fixed colors.
- **`js/standalone.js`** must be loaded right before `app.js`. Studio always keeps a backup copy: the **standalone.js** button next to **Download template** (for an older tool, or to replace a broken copy). Inside Studio it does nothing. On its own it:
  - shows `[[English text]]` in English, or in Vietnamese from `lang/vi.json` when the browser language is Vietnamese (needs a local server; a page opened as `file://` may stay in English);
  - gives a small `Studio`: `prefs` (kept in localStorage), `ui.toast`, `ui.esc`, `ui.confirm`, `ui.prompt`;
  - answers "nothing" for what only Studio has: `Studio.editors.workspace()` → `null`, `Studio.auth.user()` → `null`, `tool.file()` → `null`. `Studio.standalone` is `true`.
- So your tool must handle **no project** and **no account**: for example disable "Save to project" and say why, but keep everything else working.
- Test both ways before you publish: open `index.html` with a live preview, then install the tool in Studio.

## The page at run time

- Studio puts its theme colors at the top of `<head>` (they replace the defaults of `base.css`). Turn that off with `<meta name="everlyn-kit" content="off">`.
- Relative paths in `src`, `href`, CSS `url(...)`, `@import` and `fetch('data/x.json')` read files from your package.
- Errors that you do not catch are shown to the user as a Studio notification.
- Studio shortcuts (Ctrl+S, Ctrl+W…) still work while the tool has focus. Ctrl+C, V, X, A, Z, Y stay with your page.

## Text in two languages

- In HTML write `[[English text]]`. Studio replaces it with the user's language.
- In JS use `tool.t('Hello, {0}!', name)`.
- Put the Vietnamese text in `lang/vi.json`: `{ "English text": "Chữ tiếng Việt" }`.
- When the language changes the page reloads. If you call `tool.onLang(fn)` instead, the page does NOT reload and you must re-translate every text yourself, `[[…]]` in HTML included.

## window.tool

| Member | What it does |
|---|---|
| `tool.id`, `tool.version` | This tool's id and installed version |
| `tool.lang()` | `'en'` or `'vi'` |
| `tool.t(text, …args)` | Translate English text, fill `{0}`, `{1}` |
| `tool.file(path)` | Content of a package file (text, or a data URL for images) |
| `tool.url(path)` | A URL for a package file (`img.src`, `new Worker`) |
| `tool.files()` | List of every file in the package |
| `tool.go(path)` | Open another `.html` page of the package in this tab |
| `tool.open()` / `tool.close()` | Show / close the tool's tab |
| `tool.onLang(fn)` | Called with the new language instead of reloading |
| `tool.onTheme(fn)` | Called after the theme changes (for canvas drawings) |

## Studio APIs you can use

`window.Studio` is the Studio app. Use only these; everything else is internal and may change without notice.

| API | What it does |
|---|---|
| `Studio.ui.toast(text, type)` | Notification; type `'ok'`, `'err'` or none |
| `Studio.ui.confirm(title, text, okLabel)` | Yes/no dialog → `Promise<boolean>` |
| `Studio.ui.prompt(title, label, value)` | Text dialog → `Promise<string or null>` |
| `Studio.ui.esc(text)` | Escape text before putting it in HTML |
| `Studio.prefs.get(key, def)` / `set(key, value)` | Small saved settings; use keys `tool.<your id>…` |
| `Studio.auth.user()` | Signed-in account `{ name, avtUrl, role }` |
| `Studio.editors.workspace()` | Open project, or `null` |
| `ws.files[path]`, `ws.exists(path)` | Read a project file / check it exists |
| `await ws.mkdir(dir)`, `await ws.write(path, text)` | Create a folder / write a file on the user's disk |
| `Studio.editors.open(path)` / `openBeside(path)` | Open a project file in the editor |

Project paths look like `creative/Triggers/main.lua` or `ui/MyUI/Triggers/main.lua`. Ask before you replace a file the user already has.

## Recommended structure of app.js

`js/app.js` is split into blocks with big comment lines:

- **DO NOT CHANGE** (top and bottom): connects the page to Studio. It gives you `S`, `tool`, `t`, `PREF`, `$`, `actions` and `render`, and wires the buttons and language changes. Leave these lines as they are.
- **YOUR CODE IS HERE … END OF YOUR CODE**: everything of your own goes between these two lines.

```js
// ==================== DO NOT CHANGE ====================
(function(S, tool){
  var t = tool.t, PREF = 'tool.' + tool.id, $ = …, actions = {}, render = …;
// ================= END OF DO NOT CHANGE =================

  // ==================== YOUR CODE IS HERE ====================
  //#region [State]   data + load/save
  //#region [View]    render = function(){ … } draws everything from state
  //#region [Actions] actions.name = function(){ … } for data-act="name"
  // ==================== END OF YOUR CODE ====================

// ==================== DO NOT CHANGE ====================
  // click listener for data-act, first render()
})(window.Studio, window.tool);
// ================= END OF DO NOT CHANGE =================
```

- Keep everything inside the function: no globals.
- Set `render` once; it draws from `state`. When the language changes Studio reloads the page, so every text is translated again.
- Add a button with `data-act="name"` in `index.html` and an `actions.name` function: no extra listeners needed.
- Wrap disk and network work in `try { … } catch (e) { Studio.ui.toast(…, 'err') }`.

## Template versions

The template has its own version, written in `tool.json` as `template`. When the guide or the template changes in a way that matters, its version goes up and the change is listed below, so you can see what to update in an older tool.

| Template | Changes |
|---|---|
| **1.1.0** | The tool stands on its own: `css/base.css` (own colors, buttons, fields, check boxes; fonts and Font Awesome linked in `index.html`) and `js/standalone.js` (runs outside Studio). `app.js` no longer uses `tool.onLang`, so a language change reloads the page and the HTML text is translated too. To update an older tool: copy `css/base.css` and `js/standalone.js`, copy the `<link>` and `<script>` lines of `index.html` |
| **1.0.1** | `js/app.js` marks the **DO NOT CHANGE** blocks and where **YOUR CODE IS HERE**; `render` and `actions` come from the top block |
| **1.0.0** | First template: `tool.json`, `index.html`, `css/`, `js/app.js`, `lang/vi.json`, `icon.svg`, READMEs |

## Before you publish

- [ ] `id` is final and `version` is higher than the one on the market
- [ ] Every text in HTML is `[[…]]`, every text in JS goes through `tool.t`, and `lang/vi.json` has them
- [ ] The tool looks right in a dark and a light theme
- [ ] The tool works opened on its own (live preview), without Studio
- [ ] `README.md` says what the tool does and lists the changes of this version
