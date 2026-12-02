"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useState } from "react";
import useSWR, { type SWRConfiguration, useSWRConfig } from "swr";

import { ApiError, fetcher } from "@/lib/api";
import type { Me } from "@/lib/types";

/**
 * A server error or a dropped connection (a deploy restarting the API, a database restart, a
 * moment offline) is retried by itself, waiting a little longer each time, so the page loads
 * without anyone pressing refresh. A refusal (400, 403, 404) is shown at once and not retried;
 * 401 means the session ended and sends the person to sign in (see lib/api).
 */
const retryServerErrors: SWRConfiguration["onErrorRetry"] = (error, _key, _config, revalidate, { retryCount }) => {
  const status = (error as ApiError | undefined)?.status ?? 0;
  if (status !== 0 && status < 500) return;
  if (retryCount > 12) return;
  setTimeout(() => revalidate({ retryCount }), Math.min(30_000, 1_500 * 2 ** Math.min(retryCount, 5)));
};

/** Data for a screen. It is fetched again when the person comes back to the tab (at most every
 * 15 s), so a list left open shows what colleagues added meanwhile, with no manual refresh. */
export function useResource<T>(path: string | null) {
  return useSWR<T, ApiError>(path, fetcher, {
    revalidateOnFocus: true,
    focusThrottleInterval: 15_000,
    onErrorRetry: retryServerErrors,
  });
}

export function useMe() {
  return useSWR<Me, ApiError>("/me", fetcher, {
    revalidateOnFocus: true,
    focusThrottleInterval: 60_000,
    onErrorRetry: retryServerErrors,
  });
}

/** Drops everything cached for the old session or company, then navigates. */
export function useFreshStart() {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  return useCallback(
    async (path: string) => {
      await mutate(() => true, undefined, { revalidate: true });
      router.replace(path);
    },
    [mutate, router],
  );
}

/** Tracks pending state and the last error for a form or action. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setPending(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught
          : new ApiError(0, "unknown_error", "Something went wrong. Try again."),
      );
      return false;
    } finally {
      setPending(false);
    }
  }, []);

  const clear = useCallback(() => setError(null), []);

  return { pending, error, run, clear, field: (name: string) => error?.fields[name] };
}

export function onSubmit(handler: () => void) {
  return (event: FormEvent) => {
    event.preventDefault();
    handler();
  };
}
