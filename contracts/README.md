# psg_arcade (Sui testnet)

Daily quest and leaderboard of playsuigames.com. Trial quest: finish a Lofi Downhill race, get 0.5 testnet SUI (once per address per UTC day).

- `record_run(arcade, game, time_ms, won, clock)` saves one finished race (game 0 = Lofi Downhill, 1 = Lofi Ski).
- `claim(arcade, quest, clock)` pays a finished daily quest from the shared pool, once per UTC day.
- `deposit(arcade, coin)` tops the pool up. Anyone can call it.

Race results come from the player's browser, so this is for testnet only. The site code is in `web3/src/chain.js`.

## Testnet deployment

- Package: `0x74fc884001838ea2d31862ee1cbf1f08facdfa328866beb1ac24f3f7ac06b1c2`
- Arcade (shared): `0x9cf676fa74a63c8d56c6f823e76dfb8de82256ba943cbe33f86a7f38764c7ec5`
- Relayer: `0xc99a94dc854b7fbac4f43df153d5c9fd48b1438af2fe99d3c323a4af2e7e08ce` (its key is public in `web3/src/chain.js`, testnet only)
