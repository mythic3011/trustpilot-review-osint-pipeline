/**
 * Unit tests for ScraperOrchestrator
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScraperOrchestrator } from '../../src/scraper-orchestrator.js';
import { ScraperConfig } from '../../src/config.js';
import { Logger } from '../../src/logger.js';
import { BrowserController } from '../../src/browser-controller.js';
import { PageNavigator } from '../../src/page-navigator.js';
import { ContentExtractor, ReviewElement } from '../../src/content-extractor.js';
import { CSVExporter } from '../../src/csv-exporter.js';
import { RateLimiter } from '../../src/rate-limiter.js';
import { AuditLogWriter } from '../../src/audit-log-writer.js';

describe('ScraperOrchestrator', () => {
    let config: ScraperConfig;
    let logger: Logger;

    beforeEach(() => {
        vi.restoreAllMocks();

        config = new ScraperConfig({
            url: 'https://www.trustpilot.com/review/example.com',
            output: 'test-reviews.csv',
            maxPages: 6,
            delay: 1000
        });
        logger = new Logger();

        vi.spyOn(AuditLogWriter.prototype, 'initialize').mockResolvedValue(undefined);
        vi.spyOn(AuditLogWriter.prototype, 'appendRecord').mockResolvedValue(undefined);
        vi.spyOn(AuditLogWriter.prototype, 'appendEvent').mockResolvedValue(undefined);
        vi.spyOn(AuditLogWriter.prototype, 'writeSummary').mockResolvedValue(undefined);
        vi.spyOn(AuditLogWriter.prototype, 'getPaths').mockReturnValue({
            ndjsonPath: '/tmp/test-reviews.run-log.ndjson',
            summaryPath: '/tmp/test-reviews.run-summary.json'
        });
    });

    describe('Initialization', () => {
        it('should create an orchestrator instance', () => {
            const orchestrator = new ScraperOrchestrator(config, logger);
            expect(orchestrator).toBeDefined();
            expect(orchestrator).toBeInstanceOf(ScraperOrchestrator);
        });

        it('should accept configuration and logger', () => {
            const orchestrator = new ScraperOrchestrator(config, logger);
            expect(orchestrator).toBeDefined();
        });
    });

    describe('Pagination safety', () => {
        it('should stop after three consecutive pages with no new reviews', async () => {
            const mockPage = {} as never;
            const duplicateReview: ReviewElement = {
                rating: '5 stars',
                text: 'Same review text',
                date: '2024-01-01',
                reviewerName: 'Alice',
                title: 'Great service',
                verified: true
            };

            vi.spyOn(BrowserController.prototype, 'initialize').mockResolvedValue(undefined);
            vi.spyOn(BrowserController.prototype, 'createPage').mockResolvedValue(mockPage);
            vi.spyOn(BrowserController.prototype, 'close').mockResolvedValue(undefined);
            vi.spyOn(BrowserController.prototype, 'isInitialized').mockReturnValue(true);

            vi.spyOn(PageNavigator.prototype, 'navigateToURL').mockResolvedValue(true);
            vi.spyOn(PageNavigator.prototype, 'waitForNetworkIdle').mockResolvedValue(undefined);
            vi.spyOn(PageNavigator.prototype, 'scrollToLoadLazyContent').mockResolvedValue(undefined);
            vi.spyOn(PageNavigator.prototype, 'detectNextPageButton').mockResolvedValue(true);
            vi.spyOn(PageNavigator.prototype, 'capturePageSnapshot')
                .mockResolvedValueOnce({
                    url: 'https://www.trustpilot.com/review/example.com',
                    normalizedUrl: 'https://www.trustpilot.com/review/example.com',
                    firstSignature: 'review-1',
                    pageNumber: 1
                })
                .mockResolvedValueOnce({
                    url: 'https://www.trustpilot.com/review/example.com?page=2',
                    normalizedUrl: 'https://www.trustpilot.com/review/example.com?page=2',
                    firstSignature: 'review-1',
                    pageNumber: 2
                })
                .mockResolvedValueOnce({
                    url: 'https://www.trustpilot.com/review/example.com?page=3',
                    normalizedUrl: 'https://www.trustpilot.com/review/example.com?page=3',
                    firstSignature: 'review-1',
                    pageNumber: 3
                })
                .mockResolvedValueOnce({
                    url: 'https://www.trustpilot.com/review/example.com?page=4',
                    normalizedUrl: 'https://www.trustpilot.com/review/example.com?page=4',
                    firstSignature: 'review-1',
                    pageNumber: 4
                });
            vi.spyOn(PageNavigator.prototype, 'probeUrlPagination').mockResolvedValue({
                supported: false,
                restored: true,
                currentUrl: 'https://www.trustpilot.com/review/example.com',
                probeUrl: 'https://www.trustpilot.com/review/example.com?page=2',
                reason: 'probe disabled for duplicate-pagination test'
            });
            const clickNextPageSpy = vi.spyOn(PageNavigator.prototype, 'clickNextPage')
                .mockResolvedValue({ success: true, hasNextPage: true });

            vi.spyOn(ContentExtractor.prototype, 'extractReviews')
                .mockResolvedValueOnce([duplicateReview])
                .mockResolvedValueOnce([duplicateReview])
                .mockResolvedValueOnce([duplicateReview])
                .mockResolvedValueOnce([duplicateReview]);

            const exportSpy = vi.spyOn(CSVExporter.prototype, 'export')
                .mockResolvedValue('test-reviews.csv');
            vi.spyOn(RateLimiter.prototype, 'delay').mockResolvedValue(undefined);

            const orchestrator = new ScraperOrchestrator(config, logger);
            const result = await orchestrator.scrape();

            expect(result.totalReviews).toBe(1);
            expect(result.pagesProcessed).toBe(4);
            expect(result.runState.zeroNewPages).toBe(3);
            expect(result.runState.records.at(-1)?.stopReason).toBe('stagnant_duplicate_pages');
            expect(result.auditLogPaths.ndjsonPath).toContain('run-log.ndjson');
            expect(clickNextPageSpy).toHaveBeenCalledTimes(3);
            expect(AuditLogWriter.prototype.appendRecord).toHaveBeenCalledTimes(4);
            expect(exportSpy).toHaveBeenCalledWith(
                expect.arrayContaining([
                    expect.objectContaining({
                        reviewerName: 'Alice',
                        text: 'Same review text'
                    })
                ]),
                expect.objectContaining({ filename: 'test-reviews.csv' })
            );
        });

        it('should prefer URL pagination when probe succeeds', async () => {
            const mockPage = {} as never;
            const reviews: ReviewElement = {
                rating: '5 stars',
                text: 'Fresh review',
                date: '2024-01-01',
                reviewerName: 'Alice',
                title: 'Great service',
                verified: true
            };

            vi.spyOn(BrowserController.prototype, 'initialize').mockResolvedValue(undefined);
            vi.spyOn(BrowserController.prototype, 'createPage').mockResolvedValue(mockPage);
            vi.spyOn(BrowserController.prototype, 'close').mockResolvedValue(undefined);
            vi.spyOn(BrowserController.prototype, 'isInitialized').mockReturnValue(true);

            vi.spyOn(PageNavigator.prototype, 'navigateToURL').mockResolvedValue(true);
            vi.spyOn(PageNavigator.prototype, 'waitForNetworkIdle').mockResolvedValue(undefined);
            vi.spyOn(PageNavigator.prototype, 'scrollToLoadLazyContent').mockResolvedValue(undefined);
            vi.spyOn(PageNavigator.prototype, 'detectNextPageButton').mockResolvedValueOnce(true).mockResolvedValueOnce(false);
            vi.spyOn(PageNavigator.prototype, 'capturePageSnapshot')
                .mockResolvedValueOnce({
                    url: 'https://www.trustpilot.com/review/example.com',
                    normalizedUrl: 'https://www.trustpilot.com/review/example.com',
                    firstSignature: 'review-1',
                    pageNumber: 1
                })
                .mockResolvedValueOnce({
                    url: 'https://www.trustpilot.com/review/example.com?page=2',
                    normalizedUrl: 'https://www.trustpilot.com/review/example.com?page=2',
                    firstSignature: 'review-2',
                    pageNumber: 2
                });
            vi.spyOn(PageNavigator.prototype, 'probeUrlPagination').mockResolvedValue({
                supported: true,
                restored: true,
                currentUrl: 'https://www.trustpilot.com/review/example.com',
                probeUrl: 'https://www.trustpilot.com/review/example.com?page=2'
            });
            const navigateToPageByUrlSpy = vi.spyOn(PageNavigator.prototype, 'navigateToPageByUrl')
                .mockResolvedValue({ success: true, hasNextPage: true });
            const clickNextPageSpy = vi.spyOn(PageNavigator.prototype, 'clickNextPage')
                .mockResolvedValue({ success: true, hasNextPage: false });

            vi.spyOn(ContentExtractor.prototype, 'extractReviews')
                .mockResolvedValueOnce([reviews])
                .mockResolvedValueOnce([{ ...reviews, reviewerName: 'Bob', title: 'Second page' }]);

            vi.spyOn(CSVExporter.prototype, 'export').mockResolvedValue('test-reviews.csv');
            vi.spyOn(RateLimiter.prototype, 'delay').mockResolvedValue(undefined);

            const orchestrator = new ScraperOrchestrator(config, logger);
            const result = await orchestrator.scrape();

            expect(result.pagesProcessed).toBe(2);
            expect(result.runState.records[0].mode).toBe('click');
            expect(result.runState.records[1].mode).toBe('url');
            expect(navigateToPageByUrlSpy).toHaveBeenCalledWith(config.targetURL, 2);
            expect(clickNextPageSpy).not.toHaveBeenCalled();
        });

        it('should fall back to click pagination when URL probe fails', async () => {
            const mockPage = {} as never;
            const reviews: ReviewElement = {
                rating: '5 stars',
                text: 'Fresh review',
                date: '2024-01-01',
                reviewerName: 'Alice',
                title: 'Great service',
                verified: true
            };

            vi.spyOn(BrowserController.prototype, 'initialize').mockResolvedValue(undefined);
            vi.spyOn(BrowserController.prototype, 'createPage').mockResolvedValue(mockPage);
            vi.spyOn(BrowserController.prototype, 'close').mockResolvedValue(undefined);
            vi.spyOn(BrowserController.prototype, 'isInitialized').mockReturnValue(true);

            vi.spyOn(PageNavigator.prototype, 'navigateToURL').mockResolvedValue(true);
            vi.spyOn(PageNavigator.prototype, 'waitForNetworkIdle').mockResolvedValue(undefined);
            vi.spyOn(PageNavigator.prototype, 'scrollToLoadLazyContent').mockResolvedValue(undefined);
            vi.spyOn(PageNavigator.prototype, 'detectNextPageButton').mockResolvedValueOnce(true).mockResolvedValueOnce(false);
            vi.spyOn(PageNavigator.prototype, 'capturePageSnapshot')
                .mockResolvedValueOnce({
                    url: 'https://www.trustpilot.com/review/example.com',
                    normalizedUrl: 'https://www.trustpilot.com/review/example.com',
                    firstSignature: 'review-1',
                    pageNumber: 1
                })
                .mockResolvedValueOnce({
                    url: 'https://www.trustpilot.com/review/example.com?page=2',
                    normalizedUrl: 'https://www.trustpilot.com/review/example.com?page=2',
                    firstSignature: 'review-2',
                    pageNumber: 2
                });
            vi.spyOn(PageNavigator.prototype, 'probeUrlPagination').mockResolvedValue({
                supported: false,
                restored: true,
                currentUrl: 'https://www.trustpilot.com/review/example.com',
                probeUrl: 'https://www.trustpilot.com/review/example.com?page=2',
                reason: 'page number was not accepted'
            });
            const navigateToPageByUrlSpy = vi.spyOn(PageNavigator.prototype, 'navigateToPageByUrl')
                .mockResolvedValue({ success: true, hasNextPage: false });
            const clickNextPageSpy = vi.spyOn(PageNavigator.prototype, 'clickNextPage')
                .mockResolvedValue({ success: true, hasNextPage: true });

            vi.spyOn(ContentExtractor.prototype, 'extractReviews')
                .mockResolvedValueOnce([reviews])
                .mockResolvedValueOnce([{ ...reviews, reviewerName: 'Bob', title: 'Second page' }]);

            vi.spyOn(CSVExporter.prototype, 'export').mockResolvedValue('test-reviews.csv');
            vi.spyOn(RateLimiter.prototype, 'delay').mockResolvedValue(undefined);

            const orchestrator = new ScraperOrchestrator(config, logger);
            const result = await orchestrator.scrape();

            expect(result.pagesProcessed).toBe(2);
            expect(result.runState.records[0].fallbackTriggered).toBe(true);
            expect(result.runState.records[0].fallbackReason).toBe('probe_unsupported');
            expect(navigateToPageByUrlSpy).not.toHaveBeenCalled();
            expect(clickNextPageSpy).toHaveBeenCalledTimes(1);
        });

        it('should stop instead of continuing when URL probe cannot restore the current page', async () => {
            const mockPage = {} as never;
            const reviews: ReviewElement = {
                rating: '5 stars',
                text: 'Fresh review',
                date: '2024-01-01',
                reviewerName: 'Alice',
                title: 'Great service',
                verified: true
            };

            vi.spyOn(BrowserController.prototype, 'initialize').mockResolvedValue(undefined);
            vi.spyOn(BrowserController.prototype, 'createPage').mockResolvedValue(mockPage);
            vi.spyOn(BrowserController.prototype, 'close').mockResolvedValue(undefined);
            vi.spyOn(BrowserController.prototype, 'isInitialized').mockReturnValue(true);

            vi.spyOn(PageNavigator.prototype, 'navigateToURL').mockResolvedValue(true);
            vi.spyOn(PageNavigator.prototype, 'waitForNetworkIdle').mockResolvedValue(undefined);
            vi.spyOn(PageNavigator.prototype, 'scrollToLoadLazyContent').mockResolvedValue(undefined);
            vi.spyOn(PageNavigator.prototype, 'detectNextPageButton').mockResolvedValue(true);
            vi.spyOn(PageNavigator.prototype, 'capturePageSnapshot').mockResolvedValue({
                url: 'https://www.trustpilot.com/review/example.com',
                normalizedUrl: 'https://www.trustpilot.com/review/example.com',
                firstSignature: 'review-1',
                pageNumber: 1
            });
            vi.spyOn(PageNavigator.prototype, 'probeUrlPagination').mockResolvedValue({
                supported: false,
                restored: false,
                currentUrl: 'https://www.trustpilot.com/review/example.com',
                probeUrl: 'https://www.trustpilot.com/review/example.com?page=2',
                reason: 'failed to restore original page after probe'
            });
            const clickNextPageSpy = vi.spyOn(PageNavigator.prototype, 'clickNextPage')
                .mockResolvedValue({ success: true, hasNextPage: true });

            vi.spyOn(ContentExtractor.prototype, 'extractReviews').mockResolvedValueOnce([reviews]);

            vi.spyOn(CSVExporter.prototype, 'export').mockResolvedValue('test-reviews.csv');
            vi.spyOn(RateLimiter.prototype, 'delay').mockResolvedValue(undefined);

            const orchestrator = new ScraperOrchestrator(config, logger);
            const result = await orchestrator.scrape();

            expect(result.pagesProcessed).toBe(1);
            expect(result.errors).toContain('URL pagination probe failed to restore the current page state');
            expect(result.runState.records[0].stopReason).toBe('pagination_failed');
            expect(clickNextPageSpy).not.toHaveBeenCalled();
        });
    });
});
