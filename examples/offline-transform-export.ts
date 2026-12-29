import * as fs from 'fs/promises';
import * as path from 'path';
import { CSVExporter } from '../src/csv-exporter.js';
import { DataTransformer } from '../src/data-transformer.js';
import type { ReviewElement } from '../src/content-extractor.js';

const syntheticReviews: ReviewElement[] = [
    {
        rating: '5 stars',
        text: 'A synthetic review, with a "quoted" phrase.',
        date: '2024-01-15T00:00:00.000Z',
        reviewerName: 'Synthetic reviewer A',
        title: 'Example one',
        verified: true,
    },
    {
        rating: '4/5',
        text: 'A second synthetic review.',
        date: '2024-01-15T00:15:00+02:00',
        reviewerName: 'Synthetic reviewer B',
        title: 'Example two',
        verified: false,
    },
];

async function main(): Promise<void> {
    const output = process.argv[2];
    if (!output || process.argv.length !== 3) {
        console.error('Usage: npm run example:offline -- <new-output.csv>');
        process.exitCode = 2;
        return;
    }

    const filename = path.resolve(output);
    await fs.mkdir(path.dirname(filename), { recursive: true });
    // Reserve a new file so the example cannot overwrite an existing export.
    const file = await fs.open(filename, 'wx');
    await file.close();

    try {
        const transformer = new DataTransformer();
        const reviews = syntheticReviews.map(review => transformer.transform(review));
        const result = await new CSVExporter().export(reviews, { filename });
        console.log(`Wrote synthetic reviews to ${result}`);
    } catch (error) {
        await fs.unlink(filename);
        throw error;
    }
}

main().catch(() => {
    console.error('Could not write the example CSV. Choose a new output file in a writable directory.');
    process.exitCode = 1;
});
