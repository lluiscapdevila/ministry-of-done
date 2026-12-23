import type { Pool } from "pg";

// Observe real SQL without changing the pool or other concurrently running tests.
export async function countQueries<T>(pool: Pool, work: (observed: Pool) => Promise<T>) {
  const queries: { text: string; values: unknown[] }[] = [];
  const observed = new Proxy(pool, {
    get(target, key) {
      if (key !== "connect") return Reflect.get(target, key);
      return async () =>
        new Proxy(await target.connect(), {
          get(client, property) {
            const value = Reflect.get(client, property);
            if (property === "query")
              return (...args: unknown[]) => {
                const config = args[0] as { text: string; values?: unknown[] };
                queries.push({
                  text: typeof args[0] === "string" ? args[0] : String(config.text),
                  values: Array.isArray(args[1]) ? [...args[1]] : [...(config.values ?? [])],
                });
                return Reflect.apply(value, client, args);
              };
            return typeof value === "function" ? value.bind(client) : value;
          },
        });
    },
  });
  const result = await work(observed);
  const observedQueries = queries.filter(
    (query) => !/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL|SELECT set_config)/.test(query.text),
  );
  return {
    result,
    total: queries.length,
    statements: observedQueries.map((query) => query.text),
    queries: observedQueries,
  };
}
