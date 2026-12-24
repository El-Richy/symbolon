/** `nvidia/nemotron-super:free` → `nemotron-super`: el nombre que cabe en pantalla. */
export function shortModelName(id: string): string {
  const name = id.slice(id.lastIndexOf('/') + 1).replace(/:free$/, '');
  return name || id;
}
