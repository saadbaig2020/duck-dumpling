# Duck, Dumpling!

A phone browser game. Three dumplings share a speeding market conveyor belt: jump the red things, duck the blue ones, and be the last one standing.

Play: https://saadbaig2020.github.io/duck-dumpling/

Plain HTML and JavaScript with no build step. Serve the folder with any static web server to run it locally. Freeplay is just you, until you lose. Play alone against two bots, or open a table and invite one or two friends.

`sim.js` holds the rules, `controllers.js` the touch and bot input, `stage.js` the drawing and `audio.js` the sound. `scores.js` keeps the freeplay high scores, and the `scores` folder holds the small service that shares them. `net.js` links the phones and `sync.js` keeps an online match the same on all of them.

There is no game server. Phones find each other through the free public PeerJS meeting server, then connect directly, so players at one table can see each other's network address. Uses three.js and PeerJS (both MIT licence).

Before pushing, run `python3 tools/stamp.py`. It names the build, so phones pick up a new version as soon as the page is opened.
