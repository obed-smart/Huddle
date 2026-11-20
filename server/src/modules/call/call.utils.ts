import AppError from "../../shared/utils/apiError";
import logger from "../../shared/utils/logger";
import { callCursor, RetryOptions } from "./call.types";

export function encodeCursor(cursorObj: callCursor): string {
  return Buffer.from(JSON.stringify(cursorObj)).toString("base64");
}

export function decodeCursor(base64String: string): callCursor | undefined {
  try {
    const jsonString = Buffer.from(base64String, "base64").toString("utf-8");
    return JSON.parse(jsonString) as callCursor;
  } catch {
    throw new AppError("manipulated/malformed cursor string", 400);
  }
}



const sessionQueues = new Map<string, Promise<unknown>>();
 
export function withSessionLock<T>(
  rtcSessionId: string,
  task: () => Promise<T>,
): Promise<T> {
  const previous = sessionQueues.get(rtcSessionId) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(task);
 
  sessionQueues.set(rtcSessionId, next);
 
  next
    .finally(() => {
      if (sessionQueues.get(rtcSessionId) === next) {
        sessionQueues.delete(rtcSessionId);
      }
    })
    .catch(() => {});
 
  return next;
}




const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function withRetry<T>(
  label: string,
  fn: () => Promise<T>,
  { attempts = 3, baseDelayMs = 200, timeoutMs = 3000 }: RetryOptions = {},
): Promise<T> {
  let lastErr: unknown;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await Promise.race([
        fn(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs),
        ),
      ]);
    } catch (err) {
      lastErr = err;
      if (attempt === attempts) break;

      const delay = baseDelayMs * 2 ** (attempt - 1) * (0.5 + Math.random());
      logger.warn({ err, attempt, label }, "External call failed, retrying");
      await sleep(delay);
    }
  }

  throw lastErr;
}