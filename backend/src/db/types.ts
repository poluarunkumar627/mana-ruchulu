import type { PoolClient, QueryResult, QueryResultRow } from "pg";

export interface Queryable {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>>;
}

export interface TransactionClient extends Queryable, Pick<PoolClient, "release"> {}

export interface TransactionalDatabase extends Queryable {
  connect(): Promise<TransactionClient>;
}
