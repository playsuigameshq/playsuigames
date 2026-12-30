# psg_arcade (Sui testnet)

Daily quests and the leaderboard of playsuigames.com.

- `record_run(arcade, game, time_ms, won, clock)` saves one finished race (game 0 = Lofi Downhill, 1 = Lofi Ski).
- `claim(arcade, quest, clock)` pays a finished daily quest from the shared pool, once per UTC day.
- `deposit(arcade, coin)` tops the pool up. Anyone can call it.

Race results come from the player's browser, so this is for testnet only. The site code is in `web3/src/chain.js`.
