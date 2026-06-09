# AGENTS.md

## Cursor Cloud specific instructions

This repository is a **minimal GitHub Pages stub** for `vjarlwood.github.io` with a custom domain (`victorjarlwoodjr.me` via `CNAME`). There is no application code, build tooling, package manager, or automated test suite.

### Repository contents

- `README.md` — project title
- `CNAME` — custom domain for GitHub Pages

### Services

| Service | Required locally? | Notes |
|---------|-------------------|-------|
| GitHub Pages (hosted) | No | Production runtime; enabled in GitHub repo settings |
| Local static preview | Optional | Use to preview files before adding site content |

### Local preview

From the repo root, serve files with Python's built-in HTTP server:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080/` or curl individual files (e.g. `curl http://localhost:8080/CNAME`).

### Lint / test / build

There are no lint, test, or build commands in this repo. Validation is limited to:

1. Confirm `CNAME` contains `victorjarlwoodjr.me`
2. Confirm `README.md` is present
3. Optionally verify the hosted site responds at `https://vjarlwood.github.io` (redirects to the custom domain when configured)

### Secrets / environment variables

None required for local development.
