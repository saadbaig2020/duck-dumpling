# Duck, Dumpling! relay

A small Cloudflare Worker that passes messages between phones playing together, so they don't need to link to each other directly. It is separate from the score service and stores no scores or names. It fits in Cloudflare's free plan.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/saadbaig2020/duck-dumpling/tree/main/relay)

Set `ORIGINS` in `wrangler.jsonc` to the pages allowed to use it.
