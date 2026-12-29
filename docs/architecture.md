# Pipeline architecture

[Home](../README.md) · [Usage](../USAGE_EXAMPLES.md) · [Testing](testing.md)

## Data flow

The CLI validates options and passes configuration to the orchestrator. The orchestrator manages the browser, page navigation, extraction, transformation and CSV export.

| Module | Responsibility |
| --- | --- |
| `src/cli.ts`, `src/config.ts` | Parse and validate options |
| `src/browser-controller.ts`, `src/page-navigator.ts` | Manage the browser and page navigation |
| `src/content-extractor.ts` | Extract raw review fields |
| `src/data-transformer.ts` | Normalize ratings, text and dates |
| `src/csv-exporter.ts` | Write escaped CSV fields |
| `src/rate-limiter.ts`, `src/error-handler.ts` | Control request timing and classify errors |
| `src/scraper-orchestrator.ts` | Coordinate collection and checkpoints |

## Date handling

ISO timestamps use the UTC calendar day. Numeric offsets are applied before selecting the day, and timestamps without an offset are read as UTC. Date-only values represent calendar dates. Relative terms such as `today` use the process time zone.

The [UTC regression tests](../tests/unit/utc-dates.test.ts) cover midnight, offset and year boundaries. The [offline example](../examples/offline-transform-export.ts) exercises the transformer and exporter without visiting a site.
