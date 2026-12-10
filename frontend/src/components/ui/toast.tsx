import { clsx } from 'clsx';
import { X } from 'lucide-react';
import { createContext, ReactNode, useCallback, useContext, useState } from 'react';

type Kind = 'success' | 'info' | 'warning' | 'error';
interface Toast { id: number; kind: Kind; text: string }
const Ctx = createContext<(kind: Kind, text: string) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Kind, text: string) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-2), { id, kind, text }]);
    if (kind !== 'error') setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 5000);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 left-4 z-[60] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'} className={clsx('flex items-start gap-3 rounded-panel border bg-surface p-3 text-ui shadow-pop',
            { success: 'border-success/50', info: 'border-info/50', warning: 'border-warning/50', error: 'border-danger/60' }[t.kind])}>
            <span className={clsx('mt-1 h-2 w-2 shrink-0 rounded-full', { success: 'bg-success', info: 'bg-info', warning: 'bg-warning', error: 'bg-danger' }[t.kind])} />
            <p className="flex-1">{t.text}</p>
            <button aria-label="Dismiss" onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))} className="text-ink-muted hover:text-ink"><X size={16} /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
