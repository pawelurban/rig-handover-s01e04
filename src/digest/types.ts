// Plan morning-digest § 1. The contract every part of § 2 builds against.

export type RunStatus = 'ok' | 'retry' | 'fail';

/** One line of runs/<night>.jsonl, after parsing. */
export type RunLine = {
  at: string;
  job: string;
  status: RunStatus;
  owner: string | null;
  error?: string;
};

/** One row per job in a night. */
export type DigestRow = {
  job: string;
  /** null when the log says null; views render it as `—`. */
  owner: string | null;
  /** Every line for this job, retries included. */
  runs: number;
  /** Lines with status `retry`. */
  retries: number;
  /** Status of the job's latest line. */
  lastStatus: RunStatus;
  /** Error of the job's latest line that had one, else null. */
  lastError: string | null;
  /** `at` of the first and last line, offset kept as in the log. */
  firstAt: string;
  lastAt: string;
};

export type Night = {
  night: string;
  /** Sorted by job. Empty when the file is empty. */
  rows: DigestRow[];
  /** Lines that did not parse into a RunLine. Counted, never thrown. */
  badLines: number;
  /** Parsed lines by status, across all jobs (the board shows these). */
  counts: Record<RunStatus, number>;
};

/**
 * Reads runs/<night>.jsonl in `runsDir`.
 * Returns null when the file does not exist (routes answer 404).
 */
export type ReadNight = (runsDir: string, night: string) => Night | null;
