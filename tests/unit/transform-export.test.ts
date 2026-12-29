import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { CSVExporter } from '../../src/csv-exporter.js';
import { DataTransformer } from '../../src/data-transformer.js';

describe('UTC dates in transformed CSV exports', () => {
    const transformer = new DataTransformer();
    let temporaryDirectory: string;

    beforeEach(async () => {
        temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'review-export-test-'));
    });

    afterEach(async () => {
        await fs.rm(temporaryDirectory, { recursive: true, force: true });
    });

    it('writes normalized synthetic reviews to a new directory with CSV escaping', async () => {
        const reviews = [
            {
                rating: '5 stars',
                text: '  Sample, "quoted" text\r\nSecond line  ',
                date: '2024-01-15T00:00:00.000Z',
                reviewerName: 'Synthetic A',
                title: 'Example',
                verified: true,
            },
            {
                rating: '4/5',
                text: 'Boundary example',
                date: '2024-01-15T00:15:00+02:00',
                reviewerName: 'Synthetic B',
            },
        ].map(review => transformer.transform(review));

        const filename = path.join(temporaryDirectory, 'nested', 'reviews.csv');
        const result = await new CSVExporter().export(reviews, { filename });

        expect(result).toBe(path.resolve(filename));
        expect(await fs.readFile(result, 'utf8')).toBe(
            'rating,text,date,reviewerName,title,verified\n' +
            '5,"Sample, ""quoted"" text\nSecond line",2024-01-15,Synthetic A,Example,true\n' +
            '4,Boundary example,2024-01-14,Synthetic B,,false\n'
        );
    });
});
