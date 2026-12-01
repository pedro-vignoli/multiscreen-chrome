<p align="center">
  <img src="assets/banner.svg" alt="MultiScreen" width="100%">
</p>

**English** | [Português](README.pt-BR.md)

Chrome extension (Manifest V3) to see up to 5 websites side by side in a single tab, or spread windows across your monitors.

## Why

It was made for browser idle games. Many of them allow more than one account at the same time, and keeping several games and accounts open usually means a pile of tabs. MultiScreen puts them all on one screen, and a private screen can use a different login from the others. It was built to run well on a mid-range PC: screens load one at a time, and the ones you are not using stop being drawn.

## Highlights

- **Layouts**: 7 layouts from 2 to 5 screens. Drag the dividers to resize, and drag a screen's bar to swap places. Switching to a layout with the same number of screens, or more, does not reload the sites.
- **Each screen on its own**: back and forward with its own history, reload, search from the bar, mute, rest, open outside, focus, zoom and a "view as" phone, tablet or desktop.
- **Per-screen private mode**: a screen can load without your logins (`credentialless` iframe).
- **Light on the computer**: screens open one at a time, unused screens rest automatically (never, 5, 10, 15, 30 min or 1 hour), and a heavy page gets a warning.
- **Presets**: save, set a default, export and import as `.json`. They sync with your Google account.
- **Windows mode**: opens the screens as real windows, spread across the monitors, always in two steps.
- **Right click**: "Abrir no MultiScreen" on links and pages, and on the extension icon to bring the tabs of the current window.
- **Drag a link** onto a screen to open it there.

The interface is in Portuguese.

## How to install

1. Download the code:
   ```
   git clone https://github.com/pedro-vignoli/multiscreen-chrome.git
   ```
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `multiscreen-chrome` folder.
4. Click the extension icon to open the panel.

After changing `manifest.json`, `background.js` or `content.js`, click the reload button on the extension card.

## Shortcuts

| Keys | What |
|------|------|
| `Alt+1` to `Alt+5` | Focus screen N (press again to go back) |
| `Alt+0` or `Esc` | Back to the normal layout |
| `Alt+.` / `Alt+,` | Highlight the next / previous screen |
| `Alt+Shift+1` to `9` | Apply preset N |
| `Alt+M` | Mute the highlighted screen (or all) |
| `Alt+R` | Reload all screens, one at a time |
| `Alt+D` | Rest / wake all screens |
| `Alt+B` | Hide / show the top bar |
| `Alt+P` | Go to the preset picker |

## Security note

Many sites block being shown inside another page. To work around that, `rules.json` removes the `X-Frame-Options` and `Content-Security-Policy` headers from every frame while the extension is on, not only inside the panel. This weakens a protection against clickjacking on other sites, so keep the extension off when you are not using it.

The extension does not send any data anywhere. Settings and presets stay in `chrome.storage`.

## Structure

```
|-- manifest.json      permissions and entry points
|-- multiscreen.html   the panel (top bar and screens)
|-- multiscreen.css
|-- multiscreen.js     panel logic: layouts, screens, presets, settings
|-- background.js      icon, right-click menu, windows per monitor
|-- content.js         runs inside the screens: sound, title, shortcuts, usage
|-- rules.json         removes the iframe blocking headers
`-- tests/             development tests (not part of the extension)
```

The tests need Node 24+ and Google Chrome. See `tests/README.md`.

## License

[PolyForm Noncommercial 1.0.0](LICENSE). Free to use, change and share for personal and noncommercial purposes. Selling it or using it commercially is not allowed.
