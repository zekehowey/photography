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

The D1 database and R2 bucket are created automatically on the first deploy, and
the app creates its own tables on the first request. There are no IDs to copy
around.

## How it works

- **Tags** are free text, but each one belongs to a category: Subject, Film,
  Camera, Lens, Medium and Photographer. Categories keep the filter panel tidy;
  autocomplete reuses tags you've already typed. Edit `CATEGORIES` in
  `src/lib/tags.ts` to add, rename or reorder them.
- **Filtering** combines tags with AND: `sunset` + `Portra 400` shows sunsets
  shot on Portra 400. Tags that would leave nothing selectable are greyed out.
  The active filter is kept in the URL, so you can bookmark a view.
- **Sorting**: Newest, Oldest or Shuffle. Tiles glide to their new positions
  whenever the filter or sort changes.
- **Uploading** resizes photos in your browser before upload: a 2560px version
  for the viewer and a 1000px version for the grid, as WebP (or JPEG on older
  Safari). The original file is not stored.
- **Privacy**: by default, the whole site needs the password, including viewing.
  Set `PUBLIC_GALLERY` to `'true'` in `cloudflare.config.ts` to let anyone with
  the link browse. Uploading and editing always need the password.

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

One time, from your machine:

```bash
npx cf auth login
npm run deploy
npx cf workers secrets update ADMIN_PASSWORD
```

The last command asks for the password you'll use to sign in. Use something
long. Changing it later signs out every session.

### Deploy on every push to `main`

`.github/workflows/deploy.yml` builds and checks every pull request and deploys
every push to `main`. To turn on deploying, add two repository secrets in
GitHub (Settings → Secrets and variables → Actions):

- `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account ID
- `CLOUDFLARE_API_TOKEN`: an API token with **Workers Scripts: Edit**,
  **D1: Edit** and **Workers R2 Storage: Edit** permissions

Until both are set, the workflow only builds and checks.
