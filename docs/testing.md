# Testing guide

[Home](../README.md) · [Usage](../USAGE_EXAMPLES.md) · [Architecture](architecture.md)

## Offline checks

Install dependencies with `npm ci`, then run the TypeScript build and the CI test selection.

```bash
npm run build
npm run test:ci
```

The CI selection excludes the browser controller and rate limiter test files. `npm test` includes them. Browser integration tests are opt-in through `RUN_BROWSER_TESTS=1` and require an installed Chromium browser.

## Check UTC boundaries

Run the focused transformer and exporter tests under different process time zones.

```bash
for zone in UTC Asia/Hong_Kong America/New_York; do
  TZ="$zone" npm test -- tests/unit/data-transformer.test.ts tests/unit/utc-dates.test.ts tests/unit/csv-exporter.test.ts tests/unit/transform-export.test.ts || break
done
```

To compare actual output, run `npm run example:offline -- <new-output.csv>` once per time zone with a different filename. The example uses synthetic data and refuses to overwrite existing files.

## Troubleshooting

If Chromium is missing, run `npx playwright install chromium`. For an empty export, check the URL and whether the page still matches the extractor. Review logs for navigation errors and rate limits before retrying. Keep collection within the site’s access rules.
