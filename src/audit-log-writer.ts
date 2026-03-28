import * as fs from 'fs/promises';
import * as path from 'path';
import { AuditEventRecord, PageRunRecord, RunState, RUN_STATE_SCHEMA_VERSION } from './run-state.js';

export interface AuditLogPaths {
    ndjsonPath: string;
    summaryPath: string;
}

export class AuditLogWriter {
    private readonly paths: AuditLogPaths;

    constructor(outputFilename: string) {
        const resolvedOutput = path.resolve(outputFilename);
        const parsed = path.parse(resolvedOutput);
        this.paths = {
            ndjsonPath: path.join(parsed.dir, `${parsed.name}.run-log.ndjson`),
            summaryPath: path.join(parsed.dir, `${parsed.name}.run-summary.json`)
        };
    }

    getPaths(): AuditLogPaths {
        return { ...this.paths };
    }

    async initialize(): Promise<void> {
        await fs.mkdir(path.dirname(this.paths.ndjsonPath), { recursive: true });
        await fs.writeFile(this.paths.ndjsonPath, '', 'utf8');
    }

    async appendRecord(record: PageRunRecord): Promise<void> {
        await fs.appendFile(this.paths.ndjsonPath, `${JSON.stringify(record)}\n`, 'utf8');
    }

    async appendEvent(event: Omit<AuditEventRecord, 'schemaVersion'>): Promise<void> {
        await fs.appendFile(this.paths.ndjsonPath, `${JSON.stringify({
            schemaVersion: RUN_STATE_SCHEMA_VERSION,
            ...event
        })}\n`, 'utf8');
    }

    async writeSummary(runState: RunState): Promise<void> {
        const tempPath = `${this.paths.summaryPath}.tmp`;
        await fs.writeFile(tempPath, `${JSON.stringify(runState, null, 2)}\n`, 'utf8');
        await fs.rename(tempPath, this.paths.summaryPath);
    }
}
