export function handleApi(request: Request, splat: string): Promise<Response>;
export function couponUsable(c: unknown): boolean;
export function clearServerDbCache(collection?: string | null): void;
export function withDbReadCache<T extends Record<string, unknown>>(
  rawStore: T,
  namespace?: string,
): T;
