/**
 * URLValidator
 * Validates Trustpilot company review URLs
 */

export class URLValidator {
    private static readonly TRUSTPILOT_PATTERN = /^https:\/\/www\.trustpilot\.com\/review\/.+$/;

    /**
     * Validates if a URL is a valid Trustpilot company review URL
     * @param url - The URL to validate
     * @returns true if valid, false otherwise
     */
    static validate(url: string): boolean {
        if (!url || typeof url !== 'string') {
            return false;
        }

        try {
            // First check if it's a valid URL
            new URL(url);

            // Then check if it matches the Trustpilot pattern
            return this.TRUSTPILOT_PATTERN.test(url);
        } catch {
            return false;
        }
    }

    /**
     * Extracts the company identifier from a Trustpilot URL
     * @param url - The Trustpilot URL
     * @returns The company identifier or null if invalid
     */
    static extractCompanyId(url: string): string | null {
        if (!this.validate(url)) {
            return null;
        }

        try {
            const urlObj = new URL(url);
            const pathParts = urlObj.pathname.split('/');
            // Path format: /review/{company-id}
            const companyId = pathParts[2];
            return companyId || null;
        } catch {
            return null;
        }
    }

    /**
     * Builds a canonical paginated Trustpilot URL
     * @param url - Base Trustpilot review URL
     * @param pageNumber - 1-based page index
     * @returns Canonical URL with sorted query parameters
     */
    static buildPaginatedURL(url: string, pageNumber: number): string {
        const urlObj = new URL(url);

        if (pageNumber <= 1) {
            urlObj.searchParams.delete('page');
        } else {
            urlObj.searchParams.set('page', String(pageNumber));
        }

        urlObj.search = this.buildSortedSearch(urlObj.searchParams);
        return urlObj.toString();
    }

    /**
     * Normalizes a URL for deterministic comparison
     * @param url - URL to normalize
     * @returns Canonical URL string with sorted query parameters
     */
    static normalizeURL(url: string): string {
        const urlObj = new URL(url);
        urlObj.search = this.buildSortedSearch(urlObj.searchParams);
        return urlObj.toString();
    }

    /**
     * Extracts the page number from a Trustpilot review URL
     * @param url - URL to inspect
     * @returns Parsed page number, defaulting to 1 when absent or invalid
     */
    static extractPageNumber(url: string): number {
        try {
            const urlObj = new URL(url);
            const pageParam = urlObj.searchParams.get('page');
            const parsed = pageParam ? Number.parseInt(pageParam, 10) : 1;

            if (!Number.isInteger(parsed) || parsed < 1) {
                return 1;
            }

            return parsed;
        } catch {
            return 1;
        }
    }

    private static buildSortedSearch(searchParams: URLSearchParams): string {
        const sortedEntries = [...searchParams.entries()].sort(([leftKey, leftValue], [rightKey, rightValue]) => {
            if (leftKey === rightKey) {
                return leftValue.localeCompare(rightValue);
            }

            return leftKey.localeCompare(rightKey);
        });

        const normalizedParams = new URLSearchParams();
        for (const [key, value] of sortedEntries) {
            normalizedParams.append(key, value);
        }

        const normalizedSearch = normalizedParams.toString();
        return normalizedSearch === '' ? '' : `?${normalizedSearch}`;
    }
}
