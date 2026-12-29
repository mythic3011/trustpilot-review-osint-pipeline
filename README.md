# Trustpilot Review OSINT Pipeline

A TypeScript CLI that turns review data into CSV. The pipeline uses Playwright for page extraction and normalizes review fields before export.

## Quick start

Use Node.js 22 or 24 and npm.

```bash
npm ci
npm run example:offline -- ./sample-reviews.csv
```

The offline example uses two synthetic reviews and requires no browser or network access after installation. Choose a new filename for each run.

## See the export

![CSV exporter tests covering quotes, newlines and UTF-8](docs/media/csv-export-tests.png)

[Watch the 18-second export demo](docs/media/export.mp4) · [English captions](docs/media/export.vtt)

The demo exports the same synthetic records in three time zones and compares the files.

## Explore the project

- [Usage and CLI options](USAGE_EXAMPLES.md) covers browser setup, bounded collection and CSV fields.
- [Pipeline architecture](docs/architecture.md) explains the main modules and date handling.
- [Testing guide](docs/testing.md) lists offline checks and the optional browser tests.
- [Source](src/) and [tests](tests/) contain the implementation and regression cases.

## Build and check

```bash
npm run build
npm run test:ci
```

To use the browser collector where you have permission, install Chromium with `npx playwright install chromium` and follow the [usage guide](USAGE_EXAMPLES.md). Review site terms and privacy requirements before collecting data.
