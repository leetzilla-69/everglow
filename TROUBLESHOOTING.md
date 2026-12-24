# Troubleshooting log

| Problem | Cause | Fix |
| --- | --- | --- |
| `configure-pages` failed: Pages not found | Pages was off for the repository | Settings > Pages > Source: GitHub Actions |
| Settings page shows 404 | Signed in as someone other than the owner | Sign in as the repository's owner |
| `three` and its add-ons disagreed on versions | `three` 0.188 was newer than they support | Pinned `three` to 0.187 |
| Deep links would return 404 on GitHub Pages | Pages serves files, not routes | `scripts/pages.mjs` writes a real page for each route |
| Studio toolbar covered the side panel on wide screens | Toolbar spanned the full width | It now stops at the panel's edge |
| Undo test clicked the wrong "Fir" | Shape and colour share a name | Test now looks inside the right group |
| A second gift kept the first one's text and photo | The form wasn't cleared after sending | The form resets after each gift |
| 3D tests took minutes | No graphics card in the test machine | The main journey runs on the picture fallback; a separate test covers 3D |
