import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';
import { ScraperOrchestrator } from '../../src/scraper-orchestrator.js';
import { ScraperConfig } from '../../src/config.js';
import { Logger } from '../../src/logger.js';
import { BrowserController } from '../../src/browser-controller.js';
import { PageNavigator } from '../../src/page-navigator.js';
import { ContentExtractor, ReviewElement } from '../../src/content-extractor.js';

describe('Scraper smoke integration', () => {
    const outputDir = path.join(process.cwd(), 'test-output-integration');
    let logger: Logger;

    beforeEach(async () => {
        vi.restoreAllMocks();
        logger = new Logger();
        await fs.mkdir(outputDir, { recursive: true });
    });

    afterEach(async () => {
        await fs.rm(outputDir, { recursive: true, force: true });
    });

    it('should produce consistent artifacts for a multi-page url-pagination smoke run', async () => {
        const outputFile = path.join(outputDir, 'smoke-reviews.csv');
        const config = new ScraperConfig({
            url: 'https://www.trustpilot.com/review/example.com',
            output: outputFile,
            maxPages: 3,
            delay: 10
        });
        const mockPage = {} as never;

        vi.spyOn(BrowserController.prototype, 'initialize').mockResolvedValue(undefined as never);
        vi.spyOn(BrowserController.prototype, 'createPage').mockResolvedValue(mockPage);
        vi.spyOn(BrowserController.prototype, 'close').mockResolvedValue(undefined);
        vi.spyOn(BrowserController.prototype, 'isInitialized').mockReturnValue(true);

        vi.spyOn(PageNavigator.prototype, 'navigateToURL').mockResolvedValue(true);
        vi.spyOn(PageNavigator.prototype, 'waitForNetworkIdle').mockResolvedValue(undefined);
        vi.spyOn(PageNavigator.prototype, 'scrollToLoadLazyContent').mockResolvedValue(undefined);
        vi.spyOn(PageNavigator.prototype, 'detectNextPageButton')
            .mockResolvedValueOnce(true)
            .mockResolvedValueOnce(true)
            .mockResolvedValueOnce(false);
        vi.spyOn(PageNavigator.prototype, 'probeUrlPagination').mockResolvedValue({
            supported: true,
            restored: true,
            currentUrl: 'https://www.trustpilot.com/review/example.com',
            probeUrl: 'https://www.trustpilot.com/review/example.com?page=2'
        });
        vi.spyOn(PageNavigator.prototype, 'navigateToPageByUrl')
            .mockResolvedValueOnce({ success: true, hasNextPage: true })
            .mockResolvedValueOnce({ success: true, hasNextPage: true });
        vi.spyOn(PageNavigator.prototype, 'capturePageSnapshot')
            .mockResolvedValueOnce({
                url: 'https://www.trustpilot.com/review/example.com',
                normalizedUrl: 'https://www.trustpilot.com/review/example.com',
                firstSignature: 'first-page-review',
                pageNumber: 1
            })
            .mockResolvedValueOnce({
                url: 'https://www.trustpilot.com/review/example.com?page=2',
                normalizedUrl: 'https://www.trustpilot.com/review/example.com?page=2',
                firstSignature: 'middle-page-review',
                pageNumber: 2
            })
            .mockResolvedValueOnce({
                url: 'https://www.trustpilot.com/review/example.com?page=3',
                normalizedUrl: 'https://www.trustpilot.com/review/example.com?page=3',
                firstSignature: 'near-end-page-review',
                pageNumber: 3
            });

        vi.spyOn(ContentExtractor.prototype, 'extractReviews')
            .mockResolvedValueOnce(buildPageReviews('first', 3))
            .mockResolvedValueOnce(buildPageReviews('middle', 2))
            .mockResolvedValueOnce(buildPageReviews('end', 1));

        const orchestrator = new ScraperOrchestrator(config, logger);
        const result = await orchestrator.scrape();

        expect(result.pagesProcessed).toBe(3);
        expect(result.totalReviews).toBe(6);
        expect(result.runState.config.paginationMode).toBe('url');
        expect(result.runState.records).toHaveLength(3);
        expect(result.runState.records.map((record) => record.firstSignature)).toEqual([
            'first-page-review',
            'middle-page-review',
            'near-end-page-review'
        ]);

        const csvContent = await fs.readFile(result.outputFile, 'utf8');
        const ndjsonContent = await fs.readFile(result.auditLogPaths.ndjsonPath, 'utf8');
        const summaryContent = await fs.readFile(result.auditLogPaths.summaryPath, 'utf8');
        const summary = JSON.parse(summaryContent);
        const entries = ndjsonContent.trim().split('\n').map((line) => JSON.parse(line));
        const records = entries.filter((entry) => !entry.eventType);

        expect(csvContent).toContain('rating,text,date,reviewerName,title,verified');
        expect(records).toHaveLength(3);
        expect(summary.records).toHaveLength(3);
        expect(summary.uniqueReviews).toBe(6);
        expect(summary.zeroNewPages).toBe(0);
        expect(summary.config.paginationMode).toBe('url');
    });

    it('should stop and persist artifacts for a repeated-page stalled fixture', async () => {
        const outputFile = path.join(outputDir, 'stalled-reviews.csv');
        const config = new ScraperConfig({
            url: 'https://www.trustpilot.com/review/example.com',
            output: outputFile,
            maxPages: 6,
            delay: 10
        });
        const mockPage = {} as never;
        const repeatedReview = buildPageReviews('repeat', 1)[0];

        vi.spyOn(BrowserController.prototype, 'initialize').mockResolvedValue(undefined as never);
        vi.spyOn(BrowserController.prototype, 'createPage').mockResolvedValue(mockPage);
        vi.spyOn(BrowserController.prototype, 'close').mockResolvedValue(undefined);
        vi.spyOn(BrowserController.prototype, 'isInitialized').mockReturnValue(true);

        vi.spyOn(PageNavigator.prototype, 'navigateToURL').mockResolvedValue(true);
        vi.spyOn(PageNavigator.prototype, 'waitForNetworkIdle').mockResolvedValue(undefined);
        vi.spyOn(PageNavigator.prototype, 'scrollToLoadLazyContent').mockResolvedValue(undefined);
        vi.spyOn(PageNavigator.prototype, 'detectNextPageButton').mockResolvedValue(true);
        vi.spyOn(PageNavigator.prototype, 'probeUrlPagination').mockResolvedValue({
            supported: false,
            restored: true,
            currentUrl: 'https://www.trustpilot.com/review/example.com',
            probeUrl: 'https://www.trustpilot.com/review/example.com?page=2',
            reason: 'page number was not accepted'
        });
        vi.spyOn(PageNavigator.prototype, 'clickNextPage').mockResolvedValue({ success: true, hasNextPage: true });
        vi.spyOn(PageNavigator.prototype, 'capturePageSnapshot')
            .mockResolvedValueOnce(snapshotForPage(1, 'repeat-signature'))
            .mockResolvedValueOnce(snapshotForPage(2, 'repeat-signature'))
            .mockResolvedValueOnce(snapshotForPage(3, 'repeat-signature'))
            .mockResolvedValueOnce(snapshotForPage(4, 'repeat-signature'));

        vi.spyOn(ContentExtractor.prototype, 'extractReviews')
            .mockResolvedValueOnce([repeatedReview])
            .mockResolvedValueOnce([repeatedReview])
            .mockResolvedValueOnce([repeatedReview])
            .mockResolvedValueOnce([repeatedReview]);

        const orchestrator = new ScraperOrchestrator(config, logger);
        const result = await orchestrator.scrape();

        const summary = JSON.parse(await fs.readFile(result.auditLogPaths.summaryPath, 'utf8'));
        const entries = (await fs.readFile(result.auditLogPaths.ndjsonPath, 'utf8'))
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line));
        const records = entries.filter((entry) => !entry.eventType);
        const events = entries.filter((entry) => entry.eventType);

        expect(result.pagesProcessed).toBe(4);
        expect(result.totalReviews).toBe(1);
        expect(summary.zeroNewPages).toBe(3);
        expect(summary.records.at(-1).stopReason).toBe('stagnant_duplicate_pages');
        expect(summary.records[0].fallbackReason).toBe('probe_unsupported');
        expect(records).toHaveLength(4);
        expect(events).toEqual(expect.arrayContaining([
            expect.objectContaining({ eventType: 'fallback', fallbackReason: 'probe_unsupported' }),
            expect.objectContaining({ eventType: 'stop', stopReason: 'stagnant_duplicate_pages' })
        ]));
        expect(records.every((record) => record.firstSignature === 'repeat-signature')).toBe(true);
    });
});

function buildPageReviews(prefix: string, count: number): ReviewElement[] {
    return Array.from({ length: count }, (_, index) => ({
        rating: '5 stars',
        text: `${prefix} review text ${index + 1}`,
        date: `2024-01-0${index + 1}`,
        reviewerName: `${prefix}-reviewer-${index + 1}`,
        title: `${prefix} title ${index + 1}`,
        verified: true
    }));
}

function snapshotForPage(pageNumber: number, firstSignature: string) {
    const url = pageNumber === 1
        ? 'https://www.trustpilot.com/review/example.com'
        : `https://www.trustpilot.com/review/example.com?page=${pageNumber}`;

    return {
        url,
        normalizedUrl: url,
        firstSignature,
        pageNumber
    };
}
