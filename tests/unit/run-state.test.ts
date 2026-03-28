import { describe, expect, it } from 'vitest';
import { RUN_STATE_SCHEMA_VERSION, RunStateTracker } from '../../src/run-state.js';

describe('RunStateTracker', () => {
    it('should accumulate counters from page records', () => {
        const tracker = new RunStateTracker(new Date('2024-01-01T00:00:00Z'), 'https://www.trustpilot.com/review/example.com', {
            delayMs: 2000,
            jitterMs: 0,
            probability: 0,
            paginationMode: 'undecided'
        });

        tracker.addRecord({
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

        tracker.addRecord({
            pageIndex: 2,
            mode: 'url',
            url: 'https://www.trustpilot.com/review/example.com?page=2',
            firstSignature: 'review-21',
            extracted: 0,
            newCount: 0,
            duplicateCount: 0,
            cumulativeUnique: 18,
            validationStatus: 'empty'
        });

        tracker.addRecord({
            pageIndex: 3,
            mode: 'click',
            url: 'https://www.trustpilot.com/review/example.com?page=3',
            firstSignature: 'review-21',
            extracted: 10,
            newCount: 0,
            duplicateCount: 10,
            cumulativeUnique: 18,
            validationStatus: 'stalled'
        });

        const state = tracker.getState();

        expect(state.schemaVersion).toBe(RUN_STATE_SCHEMA_VERSION);
        expect(state.records[0].schemaVersion).toBe(RUN_STATE_SCHEMA_VERSION);
        expect(state.attemptedPages).toBe(3);
        expect(state.succeededPages).toBe(1);
        expect(state.zeroExtractedPages).toBe(1);
        expect(state.zeroNewPages).toBe(2);
        expect(state.stagnantPages).toBe(1);
        expect(state.rawExtracted).toBe(30);
        expect(state.droppedDuplicates).toBe(12);
        expect(state.uniqueReviews).toBe(18);
    });

    it('should annotate the latest record for a page', () => {
        const tracker = new RunStateTracker(new Date('2024-01-01T00:00:00Z'), 'https://www.trustpilot.com/review/example.com', {
            delayMs: 2000,
            jitterMs: 300,
            probability: 0.2,
            paginationMode: 'undecided'
        });

        tracker.addRecord({
            pageIndex: 2,
            mode: 'url',
            url: 'https://www.trustpilot.com/review/example.com?page=2',
            firstSignature: 'review-21',
            extracted: 10,
            newCount: 10,
            duplicateCount: 0,
            cumulativeUnique: 10,
            validationStatus: 'passed'
        });

        tracker.annotateLastRecord(2, {
            fallbackTriggered: true,
            fallbackReason: 'url_validation_failed',
            stopReason: 'pagination_failed'
        });

        const state = tracker.getState();
        expect(state.records[0].fallbackTriggered).toBe(true);
        expect(state.records[0].fallbackReason).toBe('url_validation_failed');
        expect(state.records[0].stopReason).toBe('pagination_failed');
    });
});
