import { AsyncLocalStorage } from "node:async_hooks";

export type RequestContext = { userId: string; plan: string; resource: string };
const store = new AsyncLocalStorage<RequestContext>();

/**
 * Wraps a request so deep AI calls can resolve the acting user's provider
 * configuration and model routing without threading a user object through every
 * existing call site (Absorb, Brainstorm, Forge, agents, debates).
 */
export function runWithRequestContext<T>(context: RequestContext, run: () => Promise<T>): Promise<T> {
  return store.run(context, run);
}

export function getRequestContext(): RequestContext | undefined {
  return store.getStore();
}
