# Emmaus

A mobile-friendly web app for preparing sermons. Choose a Bible passage, then find a story, a
current-affairs link and a missionary account that fit it, and gather them on one sermon sheet.

**Open it:** https://selvabenz.github.io/sermon-generator/ (it can be installed to the home screen)

The name comes from Luke 24, where two travellers' hearts burned as the Scriptures were opened to
them on the road to Emmaus.

## What it does

- Reads the ULT (English) and the IRV in Tamil, Malayalam and Hindi, and the ESV with your own key.
- Finds a **story**, **current affairs** from the last two weeks, and a **missionary story** for the
  verses you select, in the language of the Bible you are reading.
- Drafts an outline, keeps your notes, saves sermons on your device, and shares, copies or prints them.
- Opens offline, along with every Bible book you have already read.

## Keys

Add these in the app under Settings. They stay on your device.

| Key | Needed for | Where to get it |
| --- | --- | --- |
| BT Servant (`bts_…`) | Stories, news, missionary stories, outlines | The BT Servant team at unfoldingWord |
| ESV API | Reading the ESV | https://api.esv.org (free, non-commercial) |

AI suggestions can be wrong. Check names, dates and details before preaching. News links, sources and
dates always come from the news index, never from the AI.

## How it fits together

```
Browser app (GitHub Pages)
 ├─ bundled Bible text        public/bibles
 ├─ api.esv.org               ESV text, kept in memory only
 ├─ api.gdeltproject.org      recent headlines
 └─ relay (Cloudflare Worker) → api.btservant.ai
```

BT Servant does not accept requests straight from a web page, so `relay/` passes them on. It forwards
your key and request, stores nothing, and answers only this site.

## Development

Needs Node 22 or later.

```bash
npm install
npm run dev           # app on http://localhost:5173/sermon-generator/
npm run relay:dev     # relay on http://localhost:8787 (enter it in Settings → Relay address)
npm run typecheck && npm run lint && npm test
npm run build && npm run e2e
```

- `npm run e2e` drives the built app in a browser with simulated replies. It uses Microsoft Edge unless
  `BROWSER_CHANNEL` says otherwise (for example `chrome`).
- `npm run build-bibles` rebuilds `public/bibles` from the IRV USFM folders in `IRV_SOURCE_DIR` and the
  pinned ULT release. The result is committed, so nobody else needs those folders.
- `npm run relay:deploy` deploys the relay. Pushing to `main` deploys the app.
- To use a different relay in your own copy, set `VITE_RELAY_URL` when building and list your site in
  `ALLOWED_ORIGINS` in `relay/wrangler.toml`.

## Licences

The code is under the [MIT licence](LICENSE). The Bible texts in `public/bibles` are not: they are
adapted from these works and remain under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

- unfoldingWord® Literal Text v93, © unfoldingWord, https://www.unfoldingword.org/ult.
  This release has no 1 Chronicles, Isaiah, Jeremiah or Ezekiel.
- Indian Revised Version, Tamil, Malayalam and Hindi, © Bridge Connectivity Solutions.

Headings, notes and introductions were left out. ESV text is not part of this repository.
