import { URLValidator } from './url-validator.js';

export const RUN_STATE_SCHEMA_VERSION = 1;

export type PaginationMode = 'url' | 'click';
export type ValidationStatus = 'passed' | 'failed' | 'stalled' | 'empty';
export type StopReason =
    | 'max_pages_reached'
    | 'no_next_page'
    | 'stagnant_duplicate_pages'
    | 'pagination_failed'
    | 'page_processing_error';
export type FallbackReason =
    | 'probe_unsupported'
    | 'url_validation_failed'
    | 'url_navigation_timeout'
    | 'url_page_stalled';

export interface PageRunRecord {
    schemaVersion: number;
    pageIndex: number;
    mode: PaginationMode;
    url: string;
    normalizedUrl: string;
    firstSignature: string | null;
    extracted: number;
    newCount: number;
    duplicateCount: number;
    cumulativeUnique: number;
    validationStatus: ValidationStatus;
    stopReason?: StopReason;
    fallbackTriggered?: boolean;
    fallbackReason?: FallbackReason;
}

export interface AuditEventRecord {
    schemaVersion: number;
    eventType: 'fallback' | 'stop';
    pageIndex: number;
    fallbackReason?: FallbackReason;
    stopReason?: StopReason;
}

export interface RunConfigurationSnapshot {
    targetUrl: string;
    delayMs: number;
    jitterMs: number;
    probability: number;
    paginationMode: 'undecided' | 'url' | 'click' | 'hybrid';
}

export interface RunState {
    schemaVersion: number;
    startedAt: string;
    targetUrl: string;
    config: RunConfigurationSnapshot;
    attemptedPages: number;
    succeededPages: number;
    stagnantPages: number;
    validationFailedPages: number;
    zeroExtractedPages: number;
    zeroNewPages: number;
    rawExtracted: number;
    uniqueReviews: number;
    droppedDuplicates: number;
    records: PageRunRecord[];
}

export class RunStateTracker {
    private readonly runState: RunState;

    constructor(startedAt: Date, targetUrl: string, config: Omit<RunConfigurationSnapshot, 'targetUrl'>) {
        this.runState = {
            schemaVersion: RUN_STATE_SCHEMA_VERSION,
            startedAt: startedAt.toISOString(),
            targetUrl,
            config: {
                targetUrl,
                ...config
            },
            attemptedPages: 0,
            succeededPages: 0,
            stagnantPages: 0,
            validationFailedPages: 0,
            zeroExtractedPages: 0,
            zeroNewPages: 0,
            rawExtracted: 0,
            uniqueReviews: 0,
            droppedDuplicates: 0,
            records: []
        };
    }

    addRecord(record: Omit<PageRunRecord, 'normalizedUrl' | 'schemaVersion'> & { normalizedUrl?: string }): PageRunRecord {
        const normalizedUrl = record.normalizedUrl ?? URLValidator.normalizeURL(record.url);
        const finalRecord: PageRunRecord = {
            schemaVersion: RUN_STATE_SCHEMA_VERSION,
            ...record,
            normalizedUrl
        };

        this.runState.records.push(finalRecord);
        this.runState.attemptedPages++;
        this.runState.rawExtracted += finalRecord.extracted;
        this.runState.uniqueReviews = finalRecord.cumulativeUnique;
        this.runState.droppedDuplicates += finalRecord.duplicateCount;

        if (finalRecord.validationStatus === 'passed') {
            this.runState.succeededPages++;
        }

        if (finalRecord.validationStatus === 'stalled') {
            this.runState.stagnantPages++;
        }

        if (finalRecord.validationStatus === 'failed') {
            this.runState.validationFailedPages++;
        }

        if (finalRecord.extracted === 0) {
            this.runState.zeroExtractedPages++;
        }

        if (finalRecord.newCount === 0) {
            this.runState.zeroNewPages++;
        }

        return finalRecord;
    }

    getState(): RunState {
        return {
            ...this.runState,
            records: [...this.runState.records]
        };
    }

    annotateLastRecord(pageIndex: number, updates: Partial<PageRunRecord>): PageRunRecord | null {
        for (let index = this.runState.records.length - 1; index >= 0; index--) {
            const record = this.runState.records[index];
            if (record.pageIndex !== pageIndex) {
                continue;
            }

            const updatedRecord = {
                ...record,
                ...updates
            };
            this.runState.records[index] = updatedRecord;
            return updatedRecord;
        }

        return null;
    }

    updatePaginationMode(mode: RunConfigurationSnapshot['paginationMode']): void {
        this.runState.config.paginationMode = mode;
    }
}
