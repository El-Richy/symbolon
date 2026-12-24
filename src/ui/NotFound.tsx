import { Link } from 'react-router';
import { Coin } from './Coin';

export function NotFound() {
  return (
    <main className="mx-auto grid h-full max-w-xl place-content-center justify-items-center gap-5 p-4">
      <Coin state="broken" className="size-28" />
      <h1 className="text-2xl font-bold">Esta página no existe</h1>
      <Link to="/" className="button-primary">
        Volver al chat
      </Link>
    </main>
  );
}
