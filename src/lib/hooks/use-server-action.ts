import { useState, useCallback } from "react";
import type { ActionResult } from "@/lib/actions/types";

export function useServerAction<TInput, TResult>(
  action: (input: TInput) => Promise<ActionResult<TResult>>
) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<TResult | null>(null);

  const execute = useCallback(
    async (input: TInput) => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await action(input);
        if (result.success) {
          setData(result.data);
          return { success: true, data: result.data } as const;
        } else {
          setError(result.error);
          return { success: false, error: result.error } as const;
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : "予期せぬエラーが発生しました";
        setError(message);
        return { success: false, error: message } as const;
      } finally {
        setIsLoading(false);
      }
    },
    [action]
  );

  return { execute, isLoading, error, data };
}
