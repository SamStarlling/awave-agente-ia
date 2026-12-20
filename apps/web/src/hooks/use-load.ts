"use client";

import { useCallback, useEffect, useState } from "react";
import { errorText } from "@/lib/agents";
import { latestOnly } from "@/lib/latest";

// `load` precisa vir de um useCallback: cada nova função dispara uma nova carga.
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ load: () => Promise<T>; data?: T; error: string | null }>();
  const [begin] = useState(latestOnly);

  const reload = useCallback(async () => {
    const isLatest = begin();
    try {
      const data = await load();
      if (isLatest()) setState({ load, data, error: null });
    } catch (err) {
      // Uma recarga que falha mantém o que já estava na tela.
      if (isLatest()) {
        setState((prev) => ({
          load,
          data: prev?.load === load ? prev.data : undefined,
          error: errorText(err),
        }));
      }
    }
  }, [load, begin]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Resultado de outra carga (ex.: outro agente) não é mostrado.
  const current = state?.load === load ? state : undefined;
  return { data: current?.data, error: current?.error ?? null, loading: !current, reload };
}
