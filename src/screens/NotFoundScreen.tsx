import { TopAppBar } from '../components/TopAppBar';
import { useAura } from '../context/AuraContext';

export function NotFoundScreen() {
  const { navigateTo } = useAura();
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopAppBar mode="modal" title="Not Found" />
      <main className="flex-1 max-w-3xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl flex flex-col items-center justify-center gap-gutter-md text-center">
        <span className="font-label text-label-md text-ink-2 tracking-widest uppercase">404</span>
        <h1 className="font-headline text-headline-md text-ink">This page is not in the collection</h1>
        <p className="text-body-md text-ink-2 max-w-md">
          The product or page you are looking for may have sold out or moved.
        </p>
        <button
          type="button"
          onClick={() => navigateTo('shop')}
          className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
        >
          Browse the shop
        </button>
      </main>
    </div>
  );
}
