import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal, X } from 'lucide-react';
import { useCompactScreen } from '../../hooks/use-compact-screen';
import './workbench-actions.scss';

/** Keep the same actions mounted (including the task portal) when the menu closes. */
export function WorkbenchActions({ children }: { children: ReactNode }) {
  const compact = useCompactScreen();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!compact || !open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [compact, open]);
  return <div ref={root} className={`workbench-actions${compact ? ' workbench-actions--compact' : ''}`}>
    {compact && <button ref={trigger} type="button" className="workbench-actions__toggle" aria-label="更多操作" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? <X size={18} /> : <MoreHorizontal size={18} />}<span>{open ? '收起' : '更多'}</span>
    </button>}
    <div className="workbench-actions__content" hidden={compact && !open} onClick={event => {
      if ((event.target as Element).closest('button')) setOpen(false);
    }}>{children}</div>
  </div>;
}
