import { ValueTransformer } from "typeorm";

/** PostgreSQL numeric/bigint arrive as strings; expose them as numbers. */
export const numeric: ValueTransformer = {
  to: (v: number | null | undefined) => v,
  from: (v: string | null) => (v === null || v === undefined ? v : Number(v)),
};
