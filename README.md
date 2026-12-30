# Knock Knock

A co-op puzzle game for two, played in the browser. You are in the same cabin but in different rooms, and neither of you can get through it alone. Start by working out how to talk to each other.

**[Play it here](https://eddiemg10.github.io/knock-knock/)**

![The living room and the kitchen of the cabin](docs/cabin.jpg)

## How to play

1. One player picks a room and sends the other the invite link.
2. The other opens it, types a name, and is let in by the first.
3. Don't call each other. You'll find a way to talk once you're inside.

It runs on computers, tablets and phones, with nothing to install. A microphone helps, but you can type instead. On a computer, walk with WASD or the arrow keys, left click to use things and right click to look closer.

If you can't connect, turn off any VPN first.

## Run it yourself

You need Node 22 or newer.

```sh
npm install
npm run dev      # start a local copy
npm test         # puzzle and game rules
npm run build    # type check and build
npm run e2e      # real browsers playing each other; needs Playwright installed globally
```

To test alone, open `/?solo` and type the password from `src/admin.ts` in the code box. You get both rooms on one screen.

## How it works

It is built with TypeScript, [three.js](https://threejs.org) and [Vite](https://vite.dev). The two browsers talk directly over WebRTC, for both the game and the voices, and [Trystero](https://github.com/dmotz/trystero) introduces them, so there is no game server. The player who made the room runs the rules and sends the result to the other.

| Folder | What is in it |
| --- | --- |
| `src/core/` | Game state, and keeping the browsers in step |
| `src/puzzles/` | The rules of each puzzle |
| `src/scene/` | The 3D rooms |
| `src/net/`, `src/voice/` | The connection and the walkie-talkie sound |
| `src/ui/` | Menus, hints and messages |
| `art/` | Scripts that make the models and sounds |

Every push to `main` is tested and published to GitHub Pages.

## Credits

Models and textures: [CREDITS.md](public/assets/CREDITS.md). Sounds: [sfx/CREDITS.md](public/assets/sfx/CREDITS.md).
