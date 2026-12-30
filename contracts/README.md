# psg_arcade (Sui testnet)

Daily quests and the leaderboard of playsuigames.com.

- `record_run(arcade, game, time_ms, won, clock)` saves one finished race (game 0 = Lofi Downhill, 1 = Lofi Ski).
- `claim(arcade, quest, clock)` pays a finished daily quest from the shared pool, once per UTC day.
- `deposit(arcade, coin)` tops the pool up. Anyone can call it.

Race results come from the player's browser, so this is for testnet only. The site code is in `web3/src/chain.js`.

## Testnet deployment

- Package: `0xa4dfa6d2278d5ddf9c7b88ae188676c87a2868dc6950ec20cd17e78dcf1b5bf2`
- Arcade (shared): `0x0810d6ecf2dca9e48cbd289c41eebc6d2c3e9a37a0f3fd306eccc1bd7deaaf01`
- Relayer: `0xc99a94dc854b7fbac4f43df153d5c9fd48b1438af2fe99d3c323a4af2e7e08ce` (its key is public in `web3/src/chain.js`, testnet only)
