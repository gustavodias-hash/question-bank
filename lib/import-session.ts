// Where the importer stopped in each import (stage and selection), kept per tab in
// sessionStorage so that reloading or reopening an import continues from there.

const PREFIX = "import-selection:";

export const importSessionKey = (importId: number) => `${PREFIX}${importId}`;

/** Reset demo restarts the import IDs, so a saved stage would be applied to a different import. */
export function clearImportSessions(storage: Storage): void {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
  for (const key of keys) if (key?.startsWith(PREFIX)) storage.removeItem(key);
}
