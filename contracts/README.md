# psg_arcade (Sui testnet)

Daily quest and leaderboard of playsuigames.com. Quests are stored in the contract and changed with `set_quests` (no new publish). Trial: finish a Lofi Downhill race and a Lofi Ski race, 0.5 testnet SUI each, once per address per UTC day.

- `record_run(arcade, game, time_ms, won, clock)` saves one finished race (game 0 = Lofi Downhill, 1 = Lofi Ski).
- `claim(arcade, quest, clock)` pays a finished daily quest from the shared pool, once per UTC day.
- `deposit(arcade, coin)` tops the pool up. Anyone can call it.

Race results come from the player's browser, so this is for testnet only. The site code is in `web3/src/chain.js`.

## Testnet deployment

- Package: `0xe59652785deb5974be512c0c6a4bfac011beb19a75397555ebc237cc593e9637`
- Arcade (shared): `0x885e159cb516127e2af90c4863984ffda3fb33319896ab2c14ae5a8bdd8b8df6`
- Relayer: `0xc99a94dc854b7fbac4f43df153d5c9fd48b1438af2fe99d3c323a4af2e7e08ce` (its key is public in `web3/src/chain.js`, testnet only)
