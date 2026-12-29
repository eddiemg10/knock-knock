# Knock Knock

A two-player browser puzzle game. Each player is in a different room of the same cabin, and the only way through is to talk.

```sh
npm install
npm run dev      # then open /?solo to play both rooms on one screen, /?solo&skip to start at the breakers
npm test
npm run build
npm run e2e      # two real browsers over WebRTC; needs a global Playwright
```

## How it fits together

| Folder | What it does |
| --- | --- |
| `src/core/` | Game state, the reducer, and the session that keeps two browsers in step |
| `src/puzzles/` | Puzzle rules, one file each, as pure functions |
| `src/net/` | Moves messages between browsers. Knows nothing about the game |
| `src/scene/` | Draws a room and reports clicks. Never decides an outcome, never touches the network |
| `src/ui/` | Lobby and status messages |

A click in the scene becomes an `Intent`. The player who made the room runs `reduce` on it and sends the whole new `GameState` to the other player, and both scenes draw it through `applyState`. The contract is in `src/core/types.ts` and `src/scene/api.ts`.

## Networking

Players connect over WebRTC with [Trystero](https://github.com/dmotz/trystero), which introduces them through several public Nostr relays, so one relay being down does not stop a game. No server, account or bill is involved. Some pairs of networks cannot connect directly and need a TURN relay. The build reads its login from the repository secrets `TURN_USERNAME` and `TURN_PASSWORD`; without them there is no relay. The login ends up in the public page, so only use a plan that has no card and no balance to charge.

Voice chat uses the same connection. It is sent only to the other player, and only once both have opened their tins in the opening puzzle. A player without a microphone can type.

Pushes to `main` are tested, built and published to GitHub Pages.
