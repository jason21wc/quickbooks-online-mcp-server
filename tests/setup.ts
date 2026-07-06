import { afterEach } from "@jest/globals";
import os from "os";
import path from "path";
import { __resetIdempotency } from "../src/helpers/idempotency";

// Route the write audit log to a throwaway temp file so tests never touch the
// repo's logs/ directory. Individual tests may override QBO_WRITE_AUDIT_PATH.
process.env.QBO_WRITE_AUDIT_PATH = path.join(os.tmpdir(), "qbo-writes.test.jsonl");

// The idempotency guard is module-level in-process state; clear it between tests
// so identical payloads across unrelated tests don't trip the duplicate guard.
afterEach(() => {
  __resetIdempotency();
});
