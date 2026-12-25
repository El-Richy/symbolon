import { openSymbolonDb, type SavedConnection } from './db';

/** Las conexiones guardadas, primero la última que se usó. */
export async function listConnections(): Promise<SavedConnection[]> {
  const saved = await (await openSymbolonDb()).getAll('connections');
  return saved
    .map((connection) => ({
      ...connection,
      price: connection.price ?? null,
      images: connection.images ?? null,
    }))
    .sort((a, b) => b.usedAt - a.usedAt);
}

export async function saveConnection(connection: SavedConnection): Promise<void> {
  await (await openSymbolonDb()).put('connections', connection);
}

export async function deleteConnection(baseUrl: string): Promise<void> {
  await (await openSymbolonDb()).delete('connections', baseUrl);
}
