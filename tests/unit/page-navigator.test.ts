/**
 * Unit tests for PageNavigator
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageNavigator } from '../../src/page-navigator.js';
import { Logger } from '../../src/logger.js';

interface MockLocator {
    count: ReturnType<typeof vi.fn>;
    isVisible: ReturnType<typeof vi.fn>;
    isEnabled: ReturnType<typeof vi.fn>;
    evaluate: ReturnType<typeof vi.fn>;
    click: ReturnType<typeof vi.fn>;
    getAttribute: ReturnType<typeof vi.fn>;
    textContent: ReturnType<typeof vi.fn>;
    first: ReturnType<typeof vi.fn>;
}

const createMockLocator = (overrides: Partial<MockLocator> = {}): MockLocator => {
    const locator: MockLocator = {
        count: vi.fn().mockResolvedValue(1),
        isVisible: vi.fn().mockResolvedValue(true),
        isEnabled: vi.fn().mockResolvedValue(true),
        evaluate: vi.fn().mockResolvedValue(false),
        click: vi.fn().mockResolvedValue(undefined),
        getAttribute: vi.fn().mockResolvedValue(null),
        textContent: vi.fn().mockResolvedValue(null),
        first: vi.fn()
    };

    Object.assign(locator, overrides);
    locator.first.mockReturnValue(locator);
    return locator;
};

describe('PageNavigator', () => {
    let mockPage: Record<string, ReturnType<typeof vi.fn> | string>;
    let mockLogger: Logger;
    let navigator: PageNavigator;

    beforeEach(() => {
        mockLogger = {
            info: vi.fn(),
            warn: vi.fn(),
            error: vi.fn(),
            logRequest: vi.fn(),
            logResponse: vi.fn(),
            logConfiguration: vi.fn(),
            logPageProgress: vi.fn(),
            logSummary: vi.fn()
        } as unknown as Logger;

        mockPage = {
            goto: vi.fn(),
            waitForSelector: vi.fn(),
            evaluate: vi.fn(),
            waitForLoadState: vi.fn(),
            waitForURL: vi.fn(),
            waitForFunction: vi.fn(),
            locator: vi.fn(),
            url: vi.fn().mockReturnValue('https://www.trustpilot.com/review/example.com')
        };

        navigator = new PageNavigator(mockPage as never, mockLogger);
    });

    describe('navigateToURL', () => {
        it('should successfully navigate to a valid URL', async () => {
            const mockResponse = {
                status: () => 200
            };
            (mockPage.goto as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

            const result = await navigator.navigateToURL('https://www.trustpilot.com/review/example.com');

            expect(result).toBe(true);
            expect(mockPage.goto).toHaveBeenCalledWith(
                'https://www.trustpilot.com/review/example.com',
                expect.objectContaining({
                    waitUntil: 'domcontentloaded',
                    timeout: 30000
                })
            );
            expect(mockLogger.logRequest).toHaveBeenCalled();
            expect(mockLogger.logResponse).toHaveBeenCalled();
        });

        it('should return false for 404 response', async () => {
            const mockResponse = {
                status: () => 404
            };
            (mockPage.goto as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

            const result = await navigator.navigateToURL('https://www.trustpilot.com/review/notfound.com');

            expect(result).toBe(false);
            expect(mockLogger.error).toHaveBeenCalled();
        });

        it('should return false when navigation throws error', async () => {
            (mockPage.goto as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Network error'));

            const result = await navigator.navigateToURL('https://www.trustpilot.com/review/example.com');

            expect(result).toBe(false);
            expect(mockLogger.error).toHaveBeenCalled();
        });

        it('should return false when no response is received', async () => {
            (mockPage.goto as ReturnType<typeof vi.fn>).mockResolvedValue(null);

            const result = await navigator.navigateToURL('https://www.trustpilot.com/review/example.com');

            expect(result).toBe(false);
            expect(mockLogger.error).toHaveBeenCalled();
        });
    });

    describe('waitForContent', () => {
        it('should return true when selector appears', async () => {
            (mockPage.waitForSelector as ReturnType<typeof vi.fn>).mockResolvedValue(true);

            const result = await navigator.waitForContent('.review-card', 5000);

            expect(result).toBe(true);
            expect(mockPage.waitForSelector).toHaveBeenCalledWith(
                '.review-card',
                expect.objectContaining({
                    timeout: 5000,
                    state: 'visible'
                })
            );
        });

        it('should return false when selector times out', async () => {
            (mockPage.waitForSelector as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Timeout'));

            const result = await navigator.waitForContent('.review-card', 5000);

            expect(result).toBe(false);
            expect(mockLogger.warn).toHaveBeenCalled();
        });

        it('should use default timeout when not specified', async () => {
            (mockPage.waitForSelector as ReturnType<typeof vi.fn>).mockResolvedValue(true);

            await navigator.waitForContent('.review-card');

            expect(mockPage.waitForSelector).toHaveBeenCalledWith(
                '.review-card',
                expect.objectContaining({
                    timeout: 30000
                })
            );
        });
    });

    describe('scrollToLoadLazyContent', () => {
        it('should scroll to bottom and back to top', async () => {
            (mockPage.evaluate as ReturnType<typeof vi.fn>)
                .mockResolvedValueOnce(1000)
                .mockResolvedValueOnce(undefined)
                .mockResolvedValueOnce(1000)
                .mockResolvedValueOnce(undefined);

            await navigator.scrollToLoadLazyContent();

            expect(mockPage.evaluate).toHaveBeenCalledTimes(4);
        });

        it('should handle errors gracefully', async () => {
            (mockPage.evaluate as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Scroll error'));

            await navigator.scrollToLoadLazyContent();

            expect(mockLogger.warn).toHaveBeenCalled();
        });
    });

    describe('detectNextPageButton', () => {
        it('should return true when next page button exists and is visible', async () => {
            const mockElement = createMockLocator({
                evaluate: vi.fn().mockResolvedValue(false)
            });
            (mockPage.locator as ReturnType<typeof vi.fn>).mockReturnValue(mockElement);

            const result = await navigator.detectNextPageButton();

            expect(result).toBe(true);
        });

        it('should return false when next page button is disabled', async () => {
            const mockElement = createMockLocator({
                evaluate: vi.fn().mockResolvedValue(true)
            });
            (mockPage.locator as ReturnType<typeof vi.fn>).mockReturnValue(mockElement);

            const result = await navigator.detectNextPageButton();

            expect(result).toBe(false);
        });

        it('should return false when next page button is not visible', async () => {
            const mockElement = createMockLocator({
                isVisible: vi.fn().mockResolvedValue(false)
            });
            (mockPage.locator as ReturnType<typeof vi.fn>).mockReturnValue(mockElement);

            const result = await navigator.detectNextPageButton();

            expect(result).toBe(false);
        });

        it('should return false when no next page button exists', async () => {
            const mockElement = createMockLocator({
                count: vi.fn().mockResolvedValue(0)
            });
            (mockPage.locator as ReturnType<typeof vi.fn>).mockReturnValue(mockElement);

            const result = await navigator.detectNextPageButton();

            expect(result).toBe(false);
        });

        it('should handle errors gracefully', async () => {
            (mockPage.locator as ReturnType<typeof vi.fn>).mockImplementation(() => {
                throw new Error('Selector error');
            });

            const result = await navigator.detectNextPageButton();

            expect(result).toBe(false);
            expect(mockLogger.warn).toHaveBeenCalled();
        });
    });

    describe('clickNextPage', () => {
        it('should re-query the next button on retry so stale handles do not block pagination', async () => {
            const staleLocator = createMockLocator({
                click: vi.fn().mockRejectedValue(new Error('Element is not attached to the DOM'))
            });
            const freshLocator = createMockLocator();
            const closeLocator = createMockLocator({
                isVisible: vi.fn().mockResolvedValue(false)
            });

            let nextQueryCount = 0;
            (mockPage.locator as ReturnType<typeof vi.fn>).mockImplementation((selector: string) => {
                if (selector.includes('close') || selector.includes('dismiss') || selector.includes('[data-close-modal-icon]')) {
                    return closeLocator;
                }
                if (selector === '[data-service-review-id]') {
                    return createMockLocator({
                        getAttribute: vi.fn().mockResolvedValue('review-2')
                    });
                }
                nextQueryCount++;
                return nextQueryCount === 1 ? staleLocator : freshLocator;
            });

            (mockPage.waitForURL as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
            (mockPage.waitForFunction as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
            (mockPage.waitForLoadState as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

            const result = await navigator.clickNextPage();

            expect(result.success).toBe(true);
            expect(staleLocator.click).toHaveBeenCalledTimes(1);
            expect(freshLocator.click).toHaveBeenCalledTimes(1);
        });

        it('should return error when page state does not change after clicking', async () => {
            const nextLocator = createMockLocator();
            const closeLocator = createMockLocator({
                isVisible: vi.fn().mockResolvedValue(false)
            });

            (mockPage.locator as ReturnType<typeof vi.fn>).mockImplementation((selector: string) => {
                if (selector.includes('close') || selector.includes('dismiss') || selector.includes('[data-close-modal-icon]')) {
                    return closeLocator;
                }
                if (selector === '[data-service-review-id]') {
                    return createMockLocator({
                        getAttribute: vi.fn().mockResolvedValue('review-1')
                    });
                }
                return nextLocator;
            });

            (mockPage.waitForURL as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Timeout'));
            (mockPage.waitForFunction as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Timeout'));

            const result = await navigator.clickNextPage();

            expect(result.success).toBe(false);
            expect(result.error).toContain('Page did not advance');
        });
    });

    describe('URL pagination', () => {
        it('should detect URL pagination support only when page param is accepted and signature changes', async () => {
            const firstReviewLocator = createMockLocator({
                getAttribute: vi.fn()
                    .mockResolvedValueOnce('review-1')
                    .mockResolvedValueOnce('review-2')
                    .mockResolvedValueOnce('review-1')
            });

            (mockPage.locator as ReturnType<typeof vi.fn>).mockImplementation((selector: string) => {
                if (selector === '[data-service-review-id]') {
                    return firstReviewLocator;
                }
                return createMockLocator({ count: vi.fn().mockResolvedValue(0) });
            });

            (mockPage.goto as ReturnType<typeof vi.fn>).mockResolvedValue({ status: () => 200 });
            (mockPage.waitForLoadState as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
            (mockPage.url as ReturnType<typeof vi.fn>)
                .mockReturnValueOnce('https://www.trustpilot.com/review/example.com')
                .mockReturnValueOnce('https://www.trustpilot.com/review/example.com?page=2')
                .mockReturnValueOnce('https://www.trustpilot.com/review/example.com?page=2');

            const result = await navigator.probeUrlPagination('https://www.trustpilot.com/review/example.com');

            expect(result.supported).toBe(true);
            expect(result.probeUrl).toBe('https://www.trustpilot.com/review/example.com?page=2');
            expect(mockPage.goto).toHaveBeenNthCalledWith(
                1,
                'https://www.trustpilot.com/review/example.com?page=2',
                expect.any(Object)
            );
            expect(mockPage.goto).toHaveBeenNthCalledWith(
                2,
                'https://www.trustpilot.com/review/example.com',
                expect.any(Object)
            );
        });

        it('should reject URL pagination probe when final page number does not advance', async () => {
            const firstReviewLocator = createMockLocator({
                getAttribute: vi.fn()
                    .mockResolvedValueOnce('review-1')
                    .mockResolvedValueOnce('review-2')
                    .mockResolvedValueOnce('review-1')
            });

            (mockPage.locator as ReturnType<typeof vi.fn>).mockImplementation((selector: string) => {
                if (selector === '[data-service-review-id]') {
                    return firstReviewLocator;
                }
                return createMockLocator({ count: vi.fn().mockResolvedValue(0) });
            });

            (mockPage.goto as ReturnType<typeof vi.fn>).mockResolvedValue({ status: () => 200 });
            (mockPage.waitForLoadState as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
            (mockPage.url as ReturnType<typeof vi.fn>)
                .mockReturnValueOnce('https://www.trustpilot.com/review/example.com')
                .mockReturnValueOnce('https://www.trustpilot.com/review/example.com?utm_source=test')
                .mockReturnValueOnce('https://www.trustpilot.com/review/example.com');

            const result = await navigator.probeUrlPagination('https://www.trustpilot.com/review/example.com');

            expect(result.supported).toBe(false);
            expect(result.reason).toContain('page number');
        });

        it('should report restore failure when probe cannot return to the original page', async () => {
            const firstReviewLocator = createMockLocator({
                getAttribute: vi.fn()
                    .mockResolvedValueOnce('review-1')
                    .mockResolvedValueOnce('review-2')
            });

            (mockPage.locator as ReturnType<typeof vi.fn>).mockImplementation((selector: string) => {
                if (selector === '[data-service-review-id]') {
                    return firstReviewLocator;
                }
                return createMockLocator({ count: vi.fn().mockResolvedValue(0) });
            });

            (mockPage.goto as ReturnType<typeof vi.fn>)
                .mockResolvedValueOnce({ status: () => 200 })
                .mockResolvedValueOnce(null);
            (mockPage.waitForLoadState as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
            (mockPage.url as ReturnType<typeof vi.fn>)
                .mockReturnValueOnce('https://www.trustpilot.com/review/example.com')
                .mockReturnValueOnce('https://www.trustpilot.com/review/example.com?page=2')
                .mockReturnValueOnce('https://www.trustpilot.com/review/example.com?page=2');

            const result = await navigator.probeUrlPagination('https://www.trustpilot.com/review/example.com');

            expect(result.supported).toBe(false);
            expect(result.restored).toBe(false);
            expect(result.reason).toContain('restore');
        });

        it('should navigate by URL only when target page and signature validate', async () => {
            const firstReviewLocator = createMockLocator({
                getAttribute: vi.fn()
                    .mockResolvedValueOnce('review-1')
                    .mockResolvedValueOnce('review-2')
            });
            const nextLocator = createMockLocator();

            (mockPage.locator as ReturnType<typeof vi.fn>).mockImplementation((selector: string) => {
                if (selector === '[data-service-review-id]') {
                    return firstReviewLocator;
                }
                return nextLocator;
            });

            (mockPage.goto as ReturnType<typeof vi.fn>).mockResolvedValue({ status: () => 200 });
            (mockPage.waitForLoadState as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
            (mockPage.url as ReturnType<typeof vi.fn>)
                .mockReturnValueOnce('https://www.trustpilot.com/review/example.com?page=3');

            const result = await navigator.navigateToPageByUrl(
                'https://www.trustpilot.com/review/example.com',
                3
            );

            expect(result.success).toBe(true);
            expect(mockPage.goto).toHaveBeenCalledWith(
                'https://www.trustpilot.com/review/example.com?page=3',
                expect.any(Object)
            );
        });
    });

    describe('waitForNetworkIdle', () => {
        it('should wait for network idle state', async () => {
            (mockPage.waitForLoadState as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

            await navigator.waitForNetworkIdle();

            expect(mockPage.waitForLoadState).toHaveBeenCalledWith('networkidle', { timeout: 10000 });
        });

        it('should handle timeout gracefully', async () => {
            (mockPage.waitForLoadState as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Timeout'));

            await navigator.waitForNetworkIdle();

            expect(mockLogger.warn).toHaveBeenCalled();
        });
    });
});
