# INVADERBALL

Head-to-head paddle defense for two people sharing one phone or iPad laid
flat between them. Dark sci-fi, 8-bit vibe.

**Live:** https://invaderball-richards-projects-82456208.vercel.app

## How it plays (v1)
Each player has a paddle near their edge with their 8-bit alien fleet
behind it. Slide a finger anywhere in your half to move your paddle - both
players play simultaneously (full multi-touch). A single ball materializes
at centre after a countdown and launches at a random angle. It bounces off
walls, paddles (angle steered by where on the paddle you catch it), and
aliens - each alien hit destroys it with a predictable axis reflection and
speeds the ball up slightly. Lose your whole fleet and your rival wins.

## Tech
Pure static canvas game - no engine, no build. Fixed-timestep sim,
Press Start 2P font, procedural starfield + scanlines + vignette, WebAudio
square-wave sfx. All tuning at the top of game.js (COLS/ROWS, SPD0,
PADDLE_W, speed-up factor).

## Planned (from the design conversation)
Other projectile types, powerups, multiple balls, alien return fire.

## Deploy
`vercel --prod` from this folder (project: invaderball).
