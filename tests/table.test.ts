import { describe, expect, it, vi } from "vitest";

// The real package ships a .css entry that node cannot load; stub every export
// with a stable function so the entries can be compared binding by binding.
vi.mock("@sito/dashboard", () => {
  const stubs = new Map<string | symbol, unknown>();
  return new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === "then") return undefined;
        if (!stubs.has(name)) stubs.set(name, () => null);
        return stubs.get(name);
      },
      has: () => true,
    },
  );
});

import * as root from "@/main";
import * as table from "@/table";

// Symbols moved to `@sito/dashboard-app/table` stay on the root entry as
// aliases until 1.0.0; both entries must expose the very same binding.
describe("@sito/dashboard-app/table", () => {
  const sharedWithRoot = [
    "GlobalActions",
    "useDeleteAction",
    "useRestoreAction",
    "useEditAction",
    "useExportAction",
    "useImportAction",
    "useExportActionMutate",
    "useDeleteDialog",
    "useRestoreDialog",
    "useImportDialog",
    "useExportDialog",
  ] as const;

  it.each([
    "Table",
    "TableSelectionBar",
    "TableOptionsProvider",
    "useTableOptions",
    "useOptionalTableOptions",
  ] as const)("%s is re-exported from @sito/dashboard", (name) => {
    expect(table[name]).toBeDefined();
  });

  it.each(sharedWithRoot)(
    "%s is the same binding as the root export",
    (name) => {
      expect(table[name]).toBeDefined();
      expect(table[name]).toBe(root[name]);
    },
  );

  it("exposes TablePage only from the sub-path", () => {
    expect(typeof table.TablePage).toBe("function");
    expect("TablePage" in root).toBe(false);
  });
});
