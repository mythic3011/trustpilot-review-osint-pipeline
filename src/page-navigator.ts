/**
 * Page Navigator
 * Handles browser navigation, pagination, lazy loading, and content waiting
 */

import { Locator, Page } from 'playwright';
import { Logger } from './logger.js';
import { URLValidator } from './url-validator.js';

/**
 * Result of a navigation operation
 */
export interface NavigationResult {
    success: boolean;
    hasNextPage: boolean;
    error?: string;
}

export interface UrlPaginationProbeResult {
    supported: boolean;
    restored: boolean;
    currentUrl: string;
    probeUrl: string;
    finalUrl?: string;
    reason?: string;
}

export interface PageSnapshot {
    url: string;
    normalizedUrl: string;
    firstSignature: string | null;
    pageNumber: number;
}

const NEXT_PAGE_SELECTORS = [
    'a[data-pagination-button-next-link="true"]',
    'a[name="pagination-button-next"]',
    'a[data-pagination-button-next]',
    'button[name="pagination-button-next"]',
    'a.pagination-link--next',
    'a[aria-label*="next" i]',
    'button[aria-label*="next" i]',
    '.pagination a:last-child',
    'nav[role="navigation"] a:last-child'
] as const;

const REVIEW_STATE_SELECTORS = [
    '[data-service-review-id]',
    'article[data-service-review-card-paper]',
    'div[data-service-review-card-paper]',
    'article.review',
    'div.review-card'
] as const;

const MODAL_CLOSE_SELECTORS = [
    'button[aria-label*="close" i]',
    'button[aria-label*="dismiss" i]',
    '[data-close-modal-icon]',
    '.modal button[class*="close"]',
    '[role="dialog"] button[aria-label*="close" i]',
    '[data-authentication-modal] button[aria-label*="close" i]'
] as const;

/**
 * PageNavigator handles all browser navigation operations
 * including URL navigation, content waiting, lazy loading, and pagination
 */
export class PageNavigator {
    private page: Page;
    private logger: Logger;

    constructor(page: Page, logger: Logger) {
        this.page = page;
        this.logger = logger;
    }

    /**
     * Navigate to a URL with error handling
     * @param url - The URL to navigate to
     * @returns Promise resolving to true if navigation succeeded, false otherwise
     */
    async navigateToURL(url: string): Promise<boolean> {
        try {
            this.logger.logRequest(url, 'GET');

            const response = await this.page.goto(url, {
                waitUntil: 'domcontentloaded',
                timeout: 30000
            });

            if (!response) {
                this.logger.error(`Navigation failed: no response received for ${url}`);
                return false;
            }

            const status = response.status();
            this.logger.logResponse(url, status);

            if (status >= 400) {
                this.logger.error(`Navigation failed with status ${status} for ${url}`);
                return false;
            }

            return true;
        } catch (error) {
            this.logger.error(`Navigation error for ${url}`, error as Error);
            return false;
        }
    }

    /**
     * Wait for content to be present on the page
     * @param selector - CSS selector to wait for
     * @param timeout - Maximum time to wait in milliseconds
     * @returns Promise resolving to true if content appeared, false if timeout
     */
    async waitForContent(selector: string, timeout: number = 30000): Promise<boolean> {
        try {
            await this.page.waitForSelector(selector, {
                timeout,
                state: 'visible'
            });
            return true;
        } catch (error) {
            this.logger.warn(`Timeout waiting for selector: ${selector}`);
            return false;
        }
    }

    /**
     * Scroll the page to load lazy-loaded content
     * Scrolls once to ensure all content on the current page is loaded
     */
    async scrollToLoadLazyContent(): Promise<void> {
        try {
            // Get initial review count
            const initialHeight = await this.page.evaluate(() => document.body.scrollHeight);

            // Scroll to bottom once to trigger any lazy loading
            await this.page.evaluate(() => {
                window.scrollTo(0, document.body.scrollHeight);
            });

            // Wait for content to load
            await this.sleep(1000);

            // Check if new content was loaded
            const newHeight = await this.page.evaluate(() => document.body.scrollHeight);

            // If height changed significantly, wait a bit more for content to stabilize
            if (newHeight > initialHeight * 1.1) {
                await this.sleep(500);
            }

            // Scroll back to top
            await this.page.evaluate(() => {
                window.scrollTo(0, 0);
            });

            // Wait for any lazy-loaded content to settle
            await this.sleep(500);
        } catch (error) {
            this.logger.warn('Error during lazy content loading');
        }
    }

    /**
     * Detect if a next page button exists
     * Tries multiple common selectors for Trustpilot pagination
     * @returns Promise resolving to true if next page button exists, false otherwise
     */
    async detectNextPageButton(): Promise<boolean> {
        try {
            return (await this.getUsableNextButton()) !== null;
        } catch (error) {
            this.logger.warn('Error detecting next page button');
            return false;
        }
    }

    /**
     * Dismiss any authentication or modal dialogs that might be blocking interaction
     */
    async dismissModals(): Promise<void> {
        try {
            for (const selector of MODAL_CLOSE_SELECTORS) {
                try {
                    const closeButton = this.page.locator(selector).first();
                    if (await closeButton.count() > 0 && await closeButton.isVisible()) {
                        await closeButton.click();
                        await this.sleep(500);
                        this.logger.info('Dismissed modal dialog');
                        return;
                    }
                } catch (error) {
                    // Try next selector
                    continue;
                }
            }

            // Try pressing Escape key as fallback
            await this.page.keyboard.press('Escape');
            await this.sleep(300);
        } catch (error) {
            // Non-critical error, continue
            this.logger.warn('Could not dismiss modal');
        }
    }

    /**
     * Click the next page button and wait for navigation
     * @returns Promise resolving to NavigationResult with success status and next page availability
     */
    async clickNextPage(): Promise<NavigationResult> {
        try {
            // Dismiss any modals that might be blocking the click
            await this.dismissModals();
            const currentUrl = this.page.url();
            const previousReviewSignature = await this.getCurrentReviewSignature();

            // Try clicking with retries in case of modal interference
            for (let attempt = 0; attempt < 3; attempt++) {
                const nextButton = await this.getUsableNextButton();

                if (!nextButton) {
                    return {
                        success: false,
                        hasNextPage: false,
                        error: 'Next page button not found'
                    };
                }

                try {
                    if (attempt > 0) {
                        // Dismiss modals again before retry
                        await this.dismissModals();
                        await this.sleep(500);
                    }

                    await nextButton.click();

                    const pageAdvanced = await this.waitForPageAdvance(currentUrl, previousReviewSignature);
                    if (!pageAdvanced) {
                        this.logger.warn(`Pagination click on page did not change page state (attempt ${attempt + 1})`);
                        continue;
                    }

                    await this.page.waitForLoadState('domcontentloaded');
                    await this.waitForNetworkIdle();

                    const hasNextPage = await this.detectNextPageButton();
                    return {
                        success: true,
                        hasNextPage
                    };
                } catch (clickError) {
                    if (attempt === 2) {
                        throw clickError;
                    }
                    this.logger.warn(`Click attempt ${attempt + 1} failed, retrying...`);
                    await this.sleep(1000);
                }
            }

            return {
                success: false,
                hasNextPage: true,
                error: 'Page did not advance after clicking next page'
            };
        } catch (error) {
            this.logger.error('Error clicking next page', error as Error);
            return {
                success: false,
                hasNextPage: false,
                error: (error as Error).message
            };
        }
    }

    /**
     * Probe whether Trustpilot accepts deterministic ?page=N navigation
     * Restores the original page before returning.
     */
    async probeUrlPagination(baseUrl: string): Promise<UrlPaginationProbeResult> {
        const currentUrl = URLValidator.normalizeURL(this.page.url() || baseUrl);
        const probeUrl = URLValidator.buildPaginatedURL(baseUrl, 2);
        const currentSignature = await this.getCurrentReviewSignature();
        let finalUrl: string | undefined;
        let reason: string | undefined;
        let supported = false;
        let restored = true;

        try {
            const navigationSucceeded = await this.navigateToURL(probeUrl);
            if (!navigationSucceeded) {
                reason = 'probe navigation failed';
            } else {
                await this.waitForNetworkIdle();
                finalUrl = URLValidator.normalizeURL(this.page.url());
                const finalPageNumber = URLValidator.extractPageNumber(finalUrl);
                const finalSignature = await this.getCurrentReviewSignature();

                if (finalPageNumber !== 2) {
                    reason = 'page number was not accepted by the final URL';
                } else if (!currentSignature || !finalSignature || finalSignature === currentSignature) {
                    reason = 'review signature did not change during URL probe';
                } else {
                    supported = true;
                }
            }
        } catch (error) {
            reason = (error as Error).message;
        } finally {
            const normalizedCurrentPage = URLValidator.normalizeURL(this.page.url() || currentUrl);
            if (normalizedCurrentPage !== currentUrl) {
                restored = await this.navigateToURL(currentUrl);
                if (restored) {
                    await this.waitForNetworkIdle();
                } else {
                    supported = false;
                    reason = reason
                        ? `${reason}; failed to restore original page after probe`
                        : 'failed to restore original page after probe';
                }
            }
        }

        return {
            supported,
            restored,
            currentUrl,
            probeUrl,
            finalUrl,
            reason
        };
    }

    /**
     * Navigate directly to a page using ?page=N and validate the result
     */
    async navigateToPageByUrl(baseUrl: string, pageNumber: number): Promise<NavigationResult> {
        try {
            const previousSignature = await this.getCurrentReviewSignature();
            const targetUrl = URLValidator.buildPaginatedURL(baseUrl, pageNumber);
            const navigationSucceeded = await this.navigateToURL(targetUrl);

            if (!navigationSucceeded) {
                return {
                    success: false,
                    hasNextPage: false,
                    error: `Failed to navigate to ${targetUrl}`
                };
            }

            await this.waitForNetworkIdle();

            const finalUrl = URLValidator.normalizeURL(this.page.url());
            const finalPageNumber = URLValidator.extractPageNumber(finalUrl);
            const finalSignature = await this.getCurrentReviewSignature();

            if (finalPageNumber !== pageNumber) {
                return {
                    success: false,
                    hasNextPage: false,
                    error: `URL pagination validation failed: expected page ${pageNumber}, got ${finalPageNumber}`
                };
            }

            if (!previousSignature || !finalSignature || previousSignature === finalSignature) {
                return {
                    success: false,
                    hasNextPage: false,
                    error: 'URL pagination validation failed: review signature did not change'
                };
            }

            const hasNextPage = await this.detectNextPageButton();
            return {
                success: true,
                hasNextPage
            };
        } catch (error) {
            this.logger.error('Error navigating by URL pagination', error as Error);
            return {
                success: false,
                hasNextPage: false,
                error: (error as Error).message
            };
        }
    }

    async capturePageSnapshot(): Promise<PageSnapshot> {
        const url = this.page.url();
        return {
            url,
            normalizedUrl: URLValidator.normalizeURL(url),
            firstSignature: await this.getCurrentReviewSignature(),
            pageNumber: URLValidator.extractPageNumber(url)
        };
    }

    /**
     * Wait for network to be idle before extraction
     * Ensures all asynchronous content has loaded
     */
    async waitForNetworkIdle(): Promise<void> {
        try {
            await this.page.waitForLoadState('networkidle', { timeout: 10000 });
        } catch (error) {
            // Network idle timeout is not critical, log and continue
            this.logger.warn('Network idle timeout - continuing anyway');
        }
    }

    /**
     * Sleep utility function
     * @param milliseconds - Duration to sleep
     */
    private sleep(milliseconds: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, milliseconds));
    }

    private async getUsableNextButton(): Promise<Locator | null> {
        for (const selector of NEXT_PAGE_SELECTORS) {
            const element = this.page.locator(selector).first();

            if (await element.count() === 0) {
                continue;
            }

            if (!await element.isVisible()) {
                continue;
            }

            if (await this.isDisabled(element)) {
                continue;
            }

            return element;
        }

        return null;
    }

    private async isDisabled(element: Locator): Promise<boolean> {
        const isEnabled = await element.isEnabled();
        if (!isEnabled) {
            return true;
        }

        return element.evaluate((node) => {
            return node.hasAttribute('disabled') ||
                node.classList.contains('disabled') ||
                node.getAttribute('aria-disabled') === 'true';
        });
    }

    private async getCurrentReviewSignature(): Promise<string | null> {
        for (const selector of REVIEW_STATE_SELECTORS) {
            const element = this.page.locator(selector).first();

            if (await element.count() === 0) {
                continue;
            }

            const reviewId = await element.getAttribute('data-service-review-id');
            if (reviewId && reviewId.trim() !== '') {
                return reviewId.trim();
            }

            const text = (await element.textContent())?.trim();
            if (text) {
                return text.slice(0, 200);
            }
        }

        return null;
    }

    private async waitForPageAdvance(previousUrl: string, previousReviewSignature: string | null): Promise<boolean> {
        const pageAdvanceChecks: Array<Promise<unknown>> = [
            this.page.waitForURL((url) => url.toString() !== previousUrl, { timeout: 10000 })
        ];

        if (previousReviewSignature) {
            pageAdvanceChecks.push(
                this.page.waitForFunction(
                    ({ reviewSelectors, previousSignature }) => {
                        for (const selector of reviewSelectors) {
                            const element = document.querySelector(selector);
                            if (!element) {
                                continue;
                            }

                            const currentSignature = element.getAttribute('data-service-review-id')?.trim() ||
                                element.textContent?.trim().slice(0, 200) ||
                                '';

                            if (currentSignature !== '' && currentSignature !== previousSignature) {
                                return true;
                            }
                        }

                        return false;
                    },
                    {
                        reviewSelectors: [...REVIEW_STATE_SELECTORS],
                        previousSignature: previousReviewSignature
                    },
                    { timeout: 10000 }
                )
            );
        }

        try {
            await Promise.any(pageAdvanceChecks);
            return true;
        } catch {
            return false;
        }
    }
}
