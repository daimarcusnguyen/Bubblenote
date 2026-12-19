# bubblenote

small local note app i made for windows because i wanted smth fast that saves on my pc, no account or cloud needed. somehow still under 1 mb zipped even after v2.0.0

<img width="1366" height="724" alt="Screenshot 2026-12-19 150212" src="https://github.com/user-attachments/assets/0fcbd59a-c294-4f65-9557-90fe30d92637" />
<img width="1366" height="728" alt="Screenshot 2026-12-19 150414" src="https://github.com/user-attachments/assets/3fe2e1fa-5b21-41c7-8868-9ca5742cb750" />
<img width="1366" height="641" alt="Screenshot 2026-12-19 150328" src="https://github.com/user-attachments/assets/92ae24b1-8b20-41a0-9991-6ca420061613" />

## stuff it has rn
- **bubble mode** - compact always-on-top floating window for quick notes while doing other stuff
- **system tray** - optional close-to-tray so it stays ready without keeping a big window open
- **local .md vault** - saves locally by default, or pick a real folder in settings to store notes as plain `.md` files (easy to back up or drop into drive/onedrive if u want sync)
- **daily notes** - `ctrl+d` opens today's note (`YYYY-MM-DD`) in the Daily folder
- **wiki links & images** - type `[[` to link other notes, `ctrl+v` to paste screenshots directly
- folders (inbox, personal, work, daily or make ur own), pin notes, trash, tags, task counter
- toolbar + markdown shortcuts (`#`, `-`, `1.`, `>`, `[]` + space) and drag & drop `.md` import
- quick search / command palette (`ctrl+k`), back/forward nav, focus mode, light & dark mode

## download
grab `bubblenote-v2.0.0-win64.zip` from the [releases](../../releases) page on the right

make sure u extract all files into the same folder, keep `resources.neu` next to the `.exe` or it wont run

windows might show a smartscreen warning since the exe isnt signed, just click more info -> run anyway

## building from source
clone the repo and install deps:

```bash
npm install
npm run build
```

and use neutralinojs cli (`neu run` / `neu build`) to run or package the desktop app. check `package.json` for scripts

## shortcuts
- `Ctrl + K` - command palette / search
- `Ctrl + D` - daily note
- `Ctrl + N` - new note
- `Ctrl + Shift + F` - focus mode
- `Ctrl + \` - toggle sidebar
- `Ctrl + Shift + L` - toggle theme
- `Alt + ← / →` - back / forward
- `[[` / `Ctrl + V` - link note / paste screenshot

## mac & linux?
honestly idk how to package or test it on mac and linux yet lol, still figuring that out. since the source is up now, if anyone wants to try building it there feel free to send a PR

## license
open source under [GPL-3.0](LICENSE)

copyright (c) 2026 daimarcusnguyen
