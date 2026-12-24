import { useCallback, useLayoutEffect, useRef } from 'react';

// Ham giu nguyen qua moi lan ve nhung luon chay ban moi nhat -> dua xuong dong da memo ma dong do khong phai ve lai.
// Chi de goi trong su kien (bam, giu...), khong goi luc dang ve.
export function useStable<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useRef(fn);
  useLayoutEffect(() => { latest.current = fn; });
  return useCallback((...args: A) => latest.current(...args), []);
}
