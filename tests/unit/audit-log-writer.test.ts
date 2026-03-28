import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';
import { AuditLogWriter } from '../../src/audit-log-writer.js';
import { RUN_STATE_SCHEMA_VERSION, RunStateTracker } from '../../src/run-state.js';

describe('AuditLogWriter', () => {
    const testOutputDir = path.join(process.cwd(), 'test-output-audit');

    afterEach(async () => {
        await fs.rm(testOutputDir, { recursive: true, force: true });
    });

    it('should write ndjson records and atomic summary files that can be parsed', async () => {
        const outputFilename = path.join(testOutputDir, 'reviews.csv');
        const writer = new AuditLogWriter(outputFilename);
        const tracker = new RunStateTracker(new Date('2024-01-01T00:00:00Z'), 'https://www.trustpilot.com/review/example.com', {
            delayMs: 2500,
            jitterMs: 800,
            probability: 0.35,
            paginationMode: 'hybrid'
        });

        await writer.initialize();

        const record = tracker.addRecord({
            pageIndex: 1,
            mode: 'url',
            url: 'https://www.trustpilot.com/review/example.com',
            firstSignature: 'review-1',
            extracted: 20,
            newCount: 18,
            duplicateCount: 2,
            cumulativeUnique: 18,
            validationStatus: 'passed'
        });

        await writer.appendRecord(record);
        await writer.writeSummary(tracker.getState());

        const { ndjsonPath, summaryPath } = writer.getPaths();
        const ndjsonContent = await fs.readFile(ndjsonPath, 'utf8');
        const summaryContent = await fs.readFile(summaryPath, 'utf8');

        const parsedRecord = JSON.parse(ndjsonContent.trim());
        const parsedSummary = JSON.parse(summaryContent);

        expect(parsedRecord.schemaVersion).toBe(RUN_STATE_SCHEMA_VERSION);
        expect(parsedRecord.pageIndex).toBe(1);
        expect(parsedSummary.schemaVersion).toBe(RUN_STATE_SCHEMA_VERSION);
        expect(parsedSummary.config.delayMs).toBe(2500);
        expect(parsedSummary.config.jitterMs).toBe(800);
        expect(parsedSummary.config.probability).toBe(0.35);
        expect(parsedSummary.config.paginationMode).toBe('hybrid');
        expect(parsedSummary.records).toHaveLength(1);
        expect(parsedSummary.attemptedPages).toBe(1);
        expect(parsedSummary.uniqueReviews).toBe(18);
    });

    it('should append machine-readable fallback and stop events to ndjson', async () => {
        const outputFilename = path.join(testOutputDir, 'events.csv');
        const writer = new AuditLogWriter(outputFilename);
        const tracker = new RunStateTracker(new Date('2024-01-01T00:00:00Z'), 'https://www.trustpilot.com/review/example.com', {
            delayMs: 2500,
            jitterMs: 800,
            probability: 0.35,
            paginationMode: 'hybrid'
        });

        await writer.initialize();

        const record = tracker.addRecord({
            pageIndex: 1,
            mode: 'click',
            url: 'https://www.trustpilot.com/review/example.com',
            firstSignature: 'review-1',
            extracted: 1,
            newCount: 1,
            duplicateCount: 0,
            cumulativeUnique: 1,
            validationStatus: 'passed'
        });

        await writer.appendRecord(record);
        await writer.appendEvent({
            eventType: 'fallback',
            pageIndex: 1,
            fallbackReason: 'probe_unsupported'
        });
        await writer.appendEvent({
            eventType: 'stop',
            pageIndex: 1,
            stopReason: 'pagination_failed'
        });

        const { ndjsonPath } = writer.getPaths();
        const entries = (await fs.readFile(ndjsonPath, 'utf8'))
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line));

        expect(entries).toHaveLength(3);
        expect(entries[1].eventType).toBe('fallback');
        expect(entries[1].fallbackReason).toBe('probe_unsupported');
        expect(entries[2].eventType).toBe('stop');
        expect(entries[2].stopReason).toBe('pagination_failed');
    });
});
