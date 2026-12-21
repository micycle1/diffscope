# DiffScope

Browse a GitHub release diff one file at a time.

Paste a GitHub compare URL and DiffScope fetches the diff, lists every changed file in a sidebar, and only shows the ones you select. Useful when a release spans dozens of files and you only care about a few.

## Usage

Paste a GitHub compare URL:

```
https://github.com/owner/repo/compare/v1.0...v2.0.diff
```

Alternatively use `owner/repo/v1.0...v2.0`, or click **Open diff** to load a local Git diff file.

Then check or uncheck files in the sidebar. Use the pattern box to select files by glob (`src/**/*.cpp`) or toggle regex mode and enter a regex (`\.h$`).

The whitespace toggle hides whitespace-only changes in the view. **Copy filtered diff** always copies complete patches for the selected files, preserving hunk ranges.

## Deploy

Single static HTML file — no build step.

1. Put `index.html` in a repo
2. Enable GitHub Pages (Settings → Pages → Deploy from branch)
3. Done

## Notes

- Public comparisons are requested from the GitHub API first. If it fails, DiffScope tries third-party CORS proxies. The comparison URL is shared with these proxies; no credentials are sent.
- For private repos, save a diff locally (e.g. `git diff v1.0 v2.0 > patch.diff`) and open it in DiffScope. Local files are read in your browser and are not uploaded.
- To run the regression tests: `node --test tests/diffscope.test.cjs` (Node.js 18+).
