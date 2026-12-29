# Usage and CLI options

[Home](README.md) · [Architecture](docs/architecture.md) · [Testing](docs/testing.md)

## Offline export

Install dependencies with `npm ci`, then run the synthetic example with a new output filename.

```bash
npm run example:offline -- ./sample-reviews.csv
```

The example writes `2024-01-15` for `2024-01-15T00:00:00.000Z` and `2024-01-14` for `2024-01-15T00:15:00+02:00`. It refuses to overwrite an existing file.

## Browser collection

Install the browser and build the CLI before running the compiled entry point.

```bash
npx playwright install chromium
npm run build
npm start -- --url https://www.trustpilot.com/review/example.com --max-pages 5 --delay 5000 --output reviews.csv
```

Use a company review URL you are authorized to collect. The collector accepts an output filename without directory separators. For development, `npm run dev -- --help` shows the options without a build.

Use `--headed` to open the browser. The collector pauses in this mode so you can sign in manually if needed and press Enter in the terminal to continue. Stop if the site requests a CAPTCHA or denies access.

| Option | Purpose |
| --- | --- |
| `--url <url>` | Trustpilot company review page, required |
| `--output <filename>` | CSV filename, defaults to `reviews.csv` |
| `--max-pages <number>` | Limit the number of pages |
| `--delay <ms>` | Delay between requests, defaults to 2000 ms |
| `--headed` | Show the browser and pause for input |

The collector writes a checkpoint every 50 pages. Check logs and any checkpoint files if collection stops early.

## CSV fields

The exporter writes `rating`, `text`, `date`, `reviewerName`, `title` and `verified`. It quotes fields containing commas, quotes or newlines. Store exports securely and retain only data needed for the authorized purpose.
