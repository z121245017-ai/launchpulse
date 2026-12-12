# LaunchPulse

**A Solana launchpad survival and narrative rotation desk for writers.** Built on 2 December 2026 for Superteam × CoinGecko Long Tail, Track 1, Analytics, Data & Media.

**Day 30 had one passing pool among four measured, with 53 additional outcomes unresolved.** The edition covers 57 deliberately sampled pools across seven venues. Among seven narrative baskets, DeFi gained 0.37 percentage points of attributed capitalization share in the week to 2 December. RWA lost 0.29 points. [Read the cited weekly note](docs/results/weekly-note.md).

[Data provided by CoinGecko](https://www.coingecko.com/) · [On-chain data provided by GeckoTerminal](https://www.geckoterminal.com/)

## Open the edition

Open [dist/offline.html](dist/offline.html) directly from the checkout or an extracted archive. Its JavaScript, styles, fonts and research snapshot are embedded. Relative links in the source drawers open the archived HTTP bodies alongside the page. An 88-second English screen recording shows the two threshold examples, the weekly note and a downloaded publication card. [Watch the demo](docs/demo_launchpulse_1080p.mp4).

Choose **Pool pulse** for the [offline discovery dashboard](dist/offline.html#pulse). Compare 40 Solana pools across six windows, inspect the source of each flag, then export all matching rows as a JSON, Markdown or typed CSV brief. These two archived discovery pages are separate from the survival sample.

![Pool pulse ranking and source inspector](artifacts/screenshots/pulse-1280x800.png)

![Survival definition, measured denominators and age curve](docs/screenshots/01-survival.png)

![Weekly share change and the scope of the token basket](docs/screenshots/02-rotation.png)

![Ending-share publication card and download controls](docs/screenshots/03-card-studio.png)

## Local setup and independent replay

Reading the offline edition requires only a browser. For this public checkout use Node 24, npm 11, Python 3.9 or newer and a local Chromium. With the lockfile packages cached for your platform, run the following offline. Skip installation when the dependencies are already present.

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
npm run qa:offline
```

The checkout has no `vendor/` directory. On an uncached machine, provision the locked dependencies first. The source checks cover static analysis, the frozen inputs, tests, the build, the independent Decimal replay and both browser suites. Set `CHROMIUM_PATH` if automatic discovery fails.

### Original sealed archive

The following installer and ZIP replay instructions apply to the original release archive with its bundled tarballs and film proof. The recorded `docs/qa/` results describe that edition.

```sh
python3 scripts/offline-install.py
npm run verify:data
npm test
npm run build
node core/cli.ts --out .work/reader-export
```

For development run `npm run dev`, then open the local URL printed by Vite. For a complete review install or provide Chromium, FFmpeg with ffprobe, and gitleaks locally. Set `CHROMIUM_PATH` if the browser launcher cannot locate your existing executable. The recorded reference toolchain used Chromium 147.0.7727.15 and FFmpeg 9.1 on macOS arm64. Frozen-data verification, statistics and the publication exports use no browser.

```sh
python3 scripts/offline-qa.py --report .work/replay.json
# To test the actual ZIP, replace the argument below with its local path.
python3 scripts/offline-qa.py --zip /path/to/launchpulse-v1.0.0.zip --report .work/zip-replay.json
```

Each command creates a new empty temporary directory. On macOS the runner denies non-loopback IP connections at OS level before installing packages. Other systems need equivalent local network isolation. The suite checks a denied connection, the complete member manifest, the lock-verified install, tests, the byte-identical Vite site and single file, typed publication outputs, independent Decimal calculations, browser downloads, decoded video and privacy. Registry audits were run online against the pinned lock and are included as dated receipts. Exact reference rendering and decoded PNG hashes use the recorded browser and FFmpeg build. [Offline acceptance](docs/qa/offline.json) · [Decimal](docs/qa/decimal.json) · [Browser](docs/qa/chromium.json) · [Film](docs/qa/video.json).

## How CoinGecko API is used

The frozen edition binds 133 original public response bodies to an exact URL, UTC retrieval time and SHA-256. GeckoTerminal supplies Solana venue discovery, pool creation, token identities, current reserve and 24-hour volume, USD daily OHLCV and representative pools. CoinGecko supplies the provider-wide category tape, market-cap-ranked category members, platform mappings and historical token capitalization. Raydium's public native liquidity series supplements historical TVL for its sampled pools. Meteora's public age-filtered indices supply an additional sampling frame. [Request ledger](data/requests.json) · [CoinGecko API documentation](https://docs.coingecko.com/reference/introduction) · [GeckoTerminal API](https://www.geckoterminal.com/dex-api).

The last original response was frozen at **2026-12-02 09:56:19 UTC**. Each observation retains its own retrieval time. `npm run verify:data` checks response lengths and hashes, recomputes the snapshot from those bodies and verifies it byte for byte. The frozen snapshot SHA-256 is `8db010dddef3322e6d073e4758ee981d6535492b08d7cc552983e7f33db42c96`.

The Sources & live tab starts in Public mode. The file edition always uses the frozen cache. On the hosted index, an explicit click can read the provider. An empty Demo or Analyst key falls back to labeled cached data. The CLI accepts `--offline` for cache-only access. Choose Demo or Analyst and enter an optional key in Access settings. The key stays in memory and is sent in the corresponding CoinGecko header. `.env.example` also documents the two optional, local environment variables for the CLI. The CLI can use the machine’s configured HTTPS proxy. Keep credentials local.

```sh
npm run live -- --mode public --categories
npm run live -- --mode public --pool HUsqjTupNDPMaqR8X1Yv92P2ctGREeBywhvvKgEmPy62
# With the corresponding local variable defined
npm run live -- --mode analyst --categories
```

A pool read opens a one-address study. Category refresh changes the global tape while keeping the historical basket anchors visible. A 429 shows a wait and performs one bounded retry, or reports a longer provider-requested wait. Failed reads retain the labeled data. Public browser requests returned HTTP 200 for category, pool and OHLCV. Credential routing, cancellation and failure handling were exercised with isolated transports. [Live public receipt](docs/qa/live-public.json) · [Failure and retry receipt](docs/qa/live-errors.json).

## How Solana is used

Pool identities include the Solana network, pool address, venue and both token mints. The freezer checks these identities against each OHLCV response. Of 57 different pools, 54 returned at least one eligible candle, for **1,708** completed UTC daily USD bars. Three returned zero eligible candles. Each empty response remains available for inspection.

The 37-address general sample uses the first two ranked pages from PumpSwap, Meteora DBC, Meteora DLMM, Raydium AMM, Raydium CLMM and Orca. Age strata, venue diversity and thin reserves are deliberate selection criteria. Another 20 addresses come from four age-matched Meteora DLMM and DAMM v2 index pages. Each query covers a 0.70-day window, ordered by provider TVL, with up to 24 candidates. GeckoTerminal verifies the addresses and capture-time ages. Five fixed reserve ranks per window select the subjects. Discovery pages and overlap exclusions are archived. Rank selection and discoverable-pool selection can favor active survivors. These proportions apply to this sample. [General selection](scripts/pools.py) · [Age-matched collection](scripts/age-sample.py).

### Survival measurement

The reserve floor defaults to $10,000 and rolling USD volume to $1,000. A landmark uses the last measured reserve in the interval from elapsed day D inclusive to D+1 exclusive. A spot reserve requires its reported trailing 24-hour volume and evidence of a completed prior UTC daily candle. Native TVL uses volume from the last completed UTC day. A price candle alone cannot establish liquidity. The optional peak rule requires two distinct observed UTC dates and at least 10% retention of the highest reserve observed through the measurement.

| Pool age | Passing / assessed | Observed rate | Unresolved / selected | Full-sample bounds | Median observed peak decline |
| --- | ---: | ---: | ---: | ---: | ---: |
| Day 7 | 4 / 8 | 50.0% | 49 / 57 | 7.0%–93.0% | 6.65% across 2 pairs |
| Day 30 | 1 / 4 | 25.0% | 53 / 57 | 1.8%–94.7% | 18.23% across 1 pair |

The bounds assign every unresolved pool first below, then above the threshold. Young pools and expired follow-up are labeled right-censored. An internal missing candle, absent historical reserve or missing required peak history remains unobserved. A zero estimate has measured observations; an em dash means an estimate is unavailable. Each age has its own eligible denominator. The step curve describes these age-specific measurements and can rise between ages. It does not estimate time to irreversible failure. [Outcome rows, candles and reserves](docs/results/study.json).

### Narrative rotation

The global tape shows the provider’s reported category cap, 24-hour cap change and volume, plus volume/cap turnover. Seven narratives select up to three market-cap-ranked members from the first 100 provider results with a confirmed Solana mint. The Solana ecosystem category is a separate benchmark. There are 21 narrative memberships and 17 distinct mapped assets. Sixteen assets have paired capitalization. One selected AI-agents member lacks usable history.

For the fixed panel, use the latest positive cap at or before each UTC midnight, strictly inside the preceding two hours, seven days apart. Both dates use the same members. Split an asset’s capitalization equally among its selected narrative memberships, then sum and divide by total attributed cap. Report change in percentage points. As of 2 December, RWA accounted for 48.44% and DeFi for 38.49% of the basket. The provider’s global DeFi category separately reported a one-day change of −1.89%. Token capitalization covers all chains. These measurements do not identify deposits, withdrawals or Solana-only asset value. [Cited weekly note](docs/results/weekly-note.md).

### What a writer can take away

Select a curve point or venue, then open a named pool for its raw evidence. Open a narrative bar for its representative Solana pool and individual cap anchors. The weekly note links numerical claims to exact original fields, UTC times and SHA-256 values. Substack Markdown, plain text and an X thread are available in the interface. The five-post thread points readers to the fully cited note. [Plain text](docs/results/weekly-note.txt) · [X draft](docs/results/x-thread.txt).

The Card studio exports either study as SVG, a 1600 × 900 PNG, and a self-contained sandboxed HTML iframe. Hosts that remove iframe markup can use the PNG. JSON and CSV carry the same tables, including settings, source pointers, raw observations and nulls. Each CSV field is a JSON primitive inside RFC-style CSV quoting. An empty CSV cell means the column is absent from that row. `null`, `false`, `0` and `""` retain their distinct meanings. [Typed CSV](docs/results/study.csv) · [Source and licensing notices](THIRD_PARTY_NOTICES.md).
