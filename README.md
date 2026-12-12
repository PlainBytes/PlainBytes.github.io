# PlainBytes site

Source of https://plainbytes.github.io: a showcase of PlainBytes projects with each project's overview, docs and changelog.

The site holds layout and a list of repos. Everything about a project comes from the project's own repo, read at its **latest release tag**, so the site always matches what people can install.

## Local development

Needs Node 24+.

```sh
npm ci
npm run dev:fixtures   # offline, from the sample projects in scripts/fixtures/
npm run dev            # real data from GitHub (uses $GITHUB_TOKEN or `gh auth token`)
npm test               # unit tests + a full fixture build checked under a /preview/ base path
npm run typecheck
```

`npm run build` = `npm run fetch` (writes `.content/` and `public/_projects/`, both git-ignored) + `astro build` (writes `dist/`) + `scripts/pagefind.ts` (writes the search index to `dist/pagefind/`). `npm run dev` has no search index.

## Styles

The look comes from [`@plainbytes/ui`](https://www.npmjs.com/package/@plainbytes/ui): `src/layouts/Base.astro` imports its `fonts.css`, `tokens.css` and `components.css`. `src/styles/site.css` holds site layout only. To change a token or a component, change it in PlainBytes.Ui and bump the package here; don't override it locally.

## How content flows

1. `projects.yml` lists the repos to show, in order.
2. For each repo, `scripts/fetch-content.ts` reads the GitHub releases (drafts and pre-releases skipped; newest = latest).
3. At the latest tag it reads `plainbytes.yml` (the project manifest). If there is none, it uses the `fallback` block in `projects.yml`.
4. It renders `README.md` and every docs page **listed in the manifest** to HTML, rewriting links: listed docs → site pages, images → copied into `public/_projects/<slug>/`, anything else → GitHub at the tag.
5. Release notes become the changelog. GitHub's auto-generated boilerplate ("What's Changed", "by @user in …", "Full Changelog") is tidied.
6. Astro lays it out. Any failure stops the build, and the previous deploy stays live.

## Project manifest: `plainbytes.yml`

Each project describes itself with a `plainbytes.yml` at its repo root. Start from [templates/plainbytes.yml](templates/plainbytes.yml); the schema is [templates/plainbytes.schema.json](templates/plainbytes.schema.json) (regenerate with `npm run schema`).

Only `name` and `summary` are required. Only docs pages listed under `docs:` are published, so internal notes can live anywhere in the repo.

A project with its own website (a catalogue, a playground) sets `site:` to its URL, or to `{ url, label }` to name the link (the default is "Website"). The site links to it from the project's card, tabs and overview. A `site:` on the project's entry in `projects.yml` overrides it, so the link can show before the next release. See [Library sites](#library-sites).

## Library sites

A project's own website, such as the Ui catalogue, is a tool: a catalogue, a playground or samples. The project's overview, docs and changelog live here, so a library site has no landing page of its own:

- Point `site:` at the tool page itself, such as `https://plainbytes.github.io/PlainBytes.Ui/components/`, not at the site's root.
- If the site has a root page, redirect it to the tool page.
- Link back to the project's page here for the overview, docs and changelog.

## Search

Every PlainBytes site publishes a [Pagefind](https://pagefind.app/) index at `<site root>/pagefind/`, and the search box in each header (`pb-search` from `@plainbytes/ui`) searches its own index plus the others.

- This site's build writes `dist/pagefind/` (`scripts/pagefind.ts`). The overview, docs, changelog and home page are indexed; changelogs rank lower and the 404 page is left out. `npm run dev` has no index.
- Indexed pages carry the Pagefind filters `project` (the project's name) and `type` (`Overview`, `Docs`, `Changelog`, `Projects`; library sites use their own, such as `Catalogue`).
- `npm run fetch` looks for a library site's index for each project whose `site:` is on this origin, at the link's directory and then each parent below the root. It records the bundle as the project's `searchIndex` in `projects.json`, and the header merges every one. A site with no index is left out, and a site that can't be reached is skipped with a warning, so a library site being down never breaks a deploy.
- A library site joins search with no change here: build a Pagefind index into `<site root>/pagefind/`, tag pages with `project` and `type`, and add `pb-search` with this site's `/pagefind/` in its `data-merge`. The Ui catalogue (`site/` in PlainBytes.Ui) shows how. The index is picked up by this site's next deploy: the release dispatch, or the nightly build if the library's Pages deploy finished after it.

## Adding a project

1. Add an entry to `projects.yml` (with a `fallback` until the project has its own `plainbytes.yml`).
2. Copy [templates/notify-site.yml](templates/notify-site.yml) to the project's `.github/workflows/`.
3. Give the project access to the `SITE_DISPATCH_TOKEN` org secret.

## Deployment

`.github/workflows/deploy.yml` builds and deploys to GitHub Pages on:

- a published release in a showcased project (`repository_dispatch`, type `project-released`, sent by `notify-site.yml`);
- **Actions → Deploy → Run workflow** (manual);
- every night at 03:17 UTC (fallback for missed dispatches);
- a push to `main`.

`.github/workflows/ci.yml` runs typecheck, tests and a live build on pull requests.
