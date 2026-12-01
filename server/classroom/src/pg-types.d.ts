// `pg` is an optional runtime dependency (loaded only when DATABASE_URL is set);
// a full @types/pg install isn't needed for the Pool usage in main.ts.
declare module "pg" {
  export class Pool {
    constructor(config?: { connectionString?: string });
    query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>;
    connect(): Promise<{ query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>; release(): void }>;
    end(): Promise<void>;
  }
}
