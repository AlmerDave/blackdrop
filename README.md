<p align="center">
  <img src="docs/assets/share.jpg" width="880" alt="The word blackdrop on grey stone. The o is a ball of black goo with two white eyes, and black tendrils creep over the stone behind it.">
</p>

<h1 align="center">We are Blackdrop. We live on your desktop now.</h1>

<p align="center">
  <strong>A drop of black goo for Windows 11.</strong><br>
  It turns into your Spotify player, your clock and your search bar.<br>
  The rest of the time it climbs your windows, eats your cursor and has an opinion on all of it.
</p>

<p align="center">
  <a href="https://github.com/AlmerDave/blackdrop/releases/latest/download/Blackdrop-setup.exe"><strong>Download for Windows</strong></a> (free, 14 MB)
  &nbsp;&nbsp;&nbsp; <a href="https://almerdave.github.io/blackdrop/">See it move</a>
  &nbsp;&nbsp;&nbsp; <a href="#how-to-use-it">How to use it</a>
  &nbsp;&nbsp;&nbsp; <a href="#questions">Questions</a>
</p>

<p align="center">
  <img src="docs/assets/blackdrop.webp" width="880" alt="Blackdrop on a desktop: the ball follows the cursor, opens into three drops, becomes the Spotify player, the clock and the search bar, and is a ball again.">
</p>

That is the app's own goo, filmed as it moves and not animated by hand. Only the stone is a wallpaper.

## A widget, and Blackdrop

| | A widget | Blackdrop |
|---|---|---|
| **You open the clock** | Shows the time. | Shows the time. *"Look at us. Being useful. Disgusting."* |
| **You skip a song** | Plays the next one. | Plays the next one. *"That song had a family."* |
| **You leave your cursor lying around** | Nothing. | Eats it. *"Tastes like clicking."* |
| **You come back from lunch** | Nothing. | *"We missed you. Forget we said that."* |
| **There is an update** | A window with a progress bar. | Asks whether it may eat it. *"It had bugs in it. Protein."* |

Every one of those lines is in there, spoken out loud, with 278 others. It picks its own moments.

## What it turns into

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme-player.webp" alt="The player: cover, title and buttons on a slab of black goo with glowing waves"></td>
    <td width="50%"><img src="docs/assets/readme-clock.webp" alt="The clock: digits pulled out of a puddle of black goo"></td>
  </tr>
  <tr>
    <td><strong>Your Spotify player.</strong> Cover, title, play, skip and seek. Its surface boils to whatever your speakers play.</td>
    <td><strong>Your clock.</strong> The real time, dripping. Rest your cursor on it for a few seconds and it eats that as well.</td>
  </tr>
  <tr>
    <td><img src="docs/assets/readme-search.webp" alt="The search bar: a stretched drop of goo with a few letters typed and the apps it found"></td>
    <td><img src="docs/assets/readme-menu.webp" alt="The ball with three drops on strings: music, clock and search"></td>
  </tr>
  <tr>
    <td><strong>Your search bar.</strong> Alt+Space in any app, a few letters, Enter. It opens programs and Windows settings.</td>
    <td><strong>Itself.</strong> Click it, and three drops come out: music, clock and search. That is the whole menu.</td>
  </tr>
</table>

## Get it

1. [Download `Blackdrop-setup.exe`](https://github.com/AlmerDave/blackdrop/releases/latest/download/Blackdrop-setup.exe) and open it. There is nothing to click through.
2. Windows may say it "protected your PC". Choose **More info**, then **Run anyway**. It does that with every program it has not met yet.
3. Turn your sound on and wait a minute. The goo is slow the first time. Then it introduces itself.

No account, no admin rights, no Spotify login. Use the Spotify desktop app: the one in a browser tab does not count.

## How to use it

| Do this | And it |
|---|---|
| **Drag it** | Goes where you put it, and complains on the way. |
| **Click it** | Opens its three drops. Click one, and it becomes that. |
| **Click the small bead at the corner** of the player or the clock | Melts back into the ball. |
| **Press Alt+Space**, in any app | Comes in front as the search bar. Esc sends it away. |
| **Hold it against the top or a side of the screen** for a second | Clings there as a thin line. Pull the line and it opens like a drawer. Pull harder and it comes off. |
| **Open an app** | Waits at the top of your screen as a small island, with the time, your music and a few shortcuts. |
| **Right-click it** | Lets you send it up a window, or pass it off as one of your desktop icons. |
| **Click its icon next to the Windows clock** | Opens the control panel. Its voice, its habits and its island can be turned down or off there. |
| **Right-click that icon** | Has the way out: **Quit Blackdrop**. |

Leave it alone and it finds something to do. It naps, splits in three, turns into a frog, hunts its own drops, or climbs a window.

## Questions

**How do I make it stop talking?** Right-click its icon next to the Windows clock and take the tick off **Let it talk**. It is quiet by itself in calls, in fullscreen, when your PC is muted, and while it is a line at the edge of the screen.

**Will it slow my games down?** It stands still while a game fills the screen. For all of your memory back, turn on **Game mode** in the control panel: Blackdrop closes, and only its small icon stays, at about 1 MB.

**What does it send, and where?** Nothing about you leaves your PC. There is no account and no tracking. It asks GitHub whether there is a newer version, and asks you before it installs one. That code is in [`updates.rs`](app/src/updates.rs).

**Is it listening to me?** No. It hears what your *speakers* play, so the goo can move to the beat, and keeps none of it. It only checks *whether* your microphone is in use, so it does not talk into your calls. That is in [`audio.rs`](app/src/audio.rs) and [`quiet.rs`](app/src/quiet.rs).

**Windows 10? Mac?** It is made for Windows 11 and has not been tried on 10. There is no Mac version.

**How do I get rid of it?** Uninstall it like any other app. It will not take it personally. *It will take it personally.*

## Look inside

One WebGL shader draws all of the goo. The rest is plain JavaScript without a framework, and a small Rust program around it, made with [Tauri 2](https://tauri.app).

| Folder | What is in it |
|---|---|
| `app/src` | The Windows part: the window, the tray icon, media keys, sound levels, search, updates |
| `app/ui` | The goo (`shaders.js`), its behavior, and its [283 lines](app/ui/lines.js) |
| `preview` | The goo in a browser, with a stand-in for Windows, and the tests |
| `voice` | How its voice was made |
| `docs` | The download page |

To play with it in a browser, without installing anything:

```
python preview/serve.py
```

Then open `http://localhost:5178`. The goo takes a few minutes to get ready the first time.

The tests:

```
node preview/goo.test.js      # and the other *.test.js files there
cd app && cargo test --release
```

## Thanks

[anime.js](https://animejs.com) (MIT) and the fonts [Unbounded](https://fonts.google.com/specimen/Unbounded) and [Fredericka the Great](https://fonts.google.com/specimen/Fredericka+the+Great) (OFL). Its voice and the stone it stands on in the pictures were made with Gemini. The song in the pictures is made up. Spotify is a trademark of Spotify AB, which has nothing to do with this goo.

## Using the code

You are welcome to read it and learn from it. It has no licence for reuse yet, so please ask before you use parts of it elsewhere.
