# Lookbook

A minimal photo lookbook for collecting photography inspiration. Upload photos,
tag them (film stock, camera, subject, …), and filter the grid down to exactly
what you want to look at.

Built with SvelteKit and deployed entirely on Cloudflare:

| Piece            | Cloudflare product                           |
| ---------------- | -------------------------------------------- |
| App + API        | Workers (via `@sveltejs/adapter-cloudflare`) |
| Photo files      | R2 bucket `lookbook-photos`                  |
| Photos and tags  | D1 database `lookbook`                       |
| Login throttling | Workers rate limiting                        |

The app creates its own tables on the first request (see
`src/lib/server/schema.ts`).

## How it works

- **Tags** are free text, but each one belongs to a category: Subject, Film,
  Camera, Lens, Medium, Photographer, and Tags for anything that doesn't fit
  the others. Categories keep the filter panel tidy.
  While typing, a dropdown suggests existing tags (Enter picks the highlighted
  one), so "Landscape" and "landscape" don't end up as two tags. Tags are
  title-cased ("golden hour" → "Golden Hour") without lowering capitals you
  typed; words with a slash (f/1.8, u/name) and photographer names are kept
  as typed. Edit `CATEGORIES` in
  `src/lib/tags.ts` to add, rename or reorder them.
- **Filtering** combines tags with AND: `sunset` + `Portra 400` shows sunsets
  shot on Portra 400. Tags that would leave nothing selectable are greyed out.
  The active filter is kept in the URL, so you can bookmark a view.
- **Colour**: on upload, the browser measures how much of each photo falls into
  12 colour families. The filter panel has swatches for the colours present,
  and the Color sort arranges the grid as a spectrum. Photos uploaded before
  this existed are analysed automatically the next time you open the home page
  while signed in. Thresholds and families are in `src/lib/color.ts`.
- **Sorting**: Color (the default), Newest, Oldest or Shuffle. Tiles glide to their new positions
  whenever the filter or sort changes.
- **Tagging a batch**: on the upload page the tag editor applies to every
  photo; tap photos to tag just those. Tags only some photos have show
  outlined with a count (`Portra 400 2/5`): click to give one to all, × to
  remove it from all.
- **Uploading** resizes photos in your browser before upload: a 2560px version
  for the viewer and a 1000px version for the grid, as WebP (or JPEG on older
  Safari). The original file is not stored. Each photo can be cropped first;
  **Auto-trim border** finds a plain frame or film rebate and removes it.
- **Browser extension**: the
  [Lookbook extension](https://github.com/zekehowey/photography_extension)
  collects images from any site into a side panel where they can be cropped,
  tagged and uploaded without leaving the page (or handed to `/upload`). It
  signs in through `POST /api/session` (password → 30-day token, sent as
  `Authorization: Bearer`), reads tags from `GET /api/tags`, and uploads to
  `POST /api/photos`, which trusts the extension's fixed origin
  (`csrf.trustedOrigins` in `vite.config.ts`). Each photo keeps the page it came from, shown as a "via …" link in the
  viewer.
- **Bulk editing**: signed in, choose **Select** in the filter bar, click
  photos (or **Select all** after filtering), then **Edit** to add tags to all
  of them, remove tags from all of them, or make them public or private.
- **Editing**: signed in, open a photo and choose **Edit** to change its tags,
  crop it, make it private or public, or delete it. Cropping an existing photo
  works from its stored 2560px version.
- **Privacy**: anyone with the link can browse. Uploading and editing need the
  password, and so does seeing photos uploaded with **Make private** on. The
  home page has no links: go to `/upload` (or `/login`) to sign in.

## Develop locally

```bash
npm install
cp .dev.vars.example .dev.vars   # sets the local password
npm run dev
```

Open http://localhost:5173 and sign in with the password from `.dev.vars`.
Local D1 and R2 data lives in `.cloudflare/state/`.

`npm run check` runs the type checker. `npm run build && npm run preview` runs
the production build in the real Workers runtime.

## Deploy

The site is served at https://photos.howey.dev (set in `cloudflare.config.ts`
under `domains`).

Deploys are handled by Cloudflare Workers Builds, which is connected to this
repo: every push to `main` builds and deploys the `lookbook` Worker. Build logs
are in the Cloudflare dashboard under Workers & Pages → lookbook → Deployments.

`.github/workflows/check.yml` type-checks and builds every pull request.

To deploy by hand instead:

```bash
npx cf auth login
npm run deploy
```

To change the sign-in password (this signs out every session):

```bash
npx cf workers secrets update ADMIN_PASSWORD
```
