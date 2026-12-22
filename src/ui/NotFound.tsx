import { Link } from 'react-router';

export function NotFound() {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Esta página no existe</h1>
      <Link to="/">Volver al chat</Link>
    </main>
  );
}
