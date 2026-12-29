import { describe, expect, it } from 'vitest';
import { DataTransformer } from '../../src/data-transformer.js';

describe('UTC date normalization', () => {
    const transformer = new DataTransformer();

    it.each([
        ['2024-01-15T00:00:00.000Z', '2024-01-15'],
        ['2024-01-15T23:59:59.999Z', '2024-01-15'],
        ['2024-01-15T00:15:00+02:00', '2024-01-14'],
        ['2024-01-15T23:45:00-05:00', '2024-01-16'],
        ['2024-03-01T00:00:00+01:00', '2024-02-29'],
        ['2024-12-31T23:30:00-02:00', '2025-01-01'],
        ['2024-01-15T23:30:00', '2024-01-15'],
        ['2024-01-15', '2024-01-15'],
    ])('normalizes %s to the UTC date %s', (input, expected) => {
        expect(transformer.normalizeDate(input)).toBe(expected);
    });
});
