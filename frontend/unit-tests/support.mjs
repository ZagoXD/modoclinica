// Adapta a interface de node:test usada pelos casos (t.mock.method, mock.calls[i].arguments,
// mock.callCount()) ao Vitest, para os testes migrarem com os mesmos nomes e asserções.
import { test as vitest, vi } from "vitest";

function method(object, name, implementation) {
  const spy = vi.spyOn(object, name);
  if (implementation) spy.mockImplementation(implementation);
  return {
    mock: {
      get calls() {
        return spy.mock.calls.map((args) => ({ arguments: args }));
      },
      callCount: () => spy.mock.calls.length,
    },
  };
}

export function test(name, body) {
  return vitest(name, async () => {
    try {
      await body({ mock: { method } });
    } finally {
      vi.restoreAllMocks();
    }
  });
}
