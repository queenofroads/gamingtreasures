import type { ComponentChildren } from 'preact';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import './dialog.css';

interface Props {
  title: string;
  /** Gets the focus back. Safari does not focus a button that is clicked, so it must be named. */
  opener: HTMLElement;
  onClose: () => void;
  children: ComponentChildren;
}

/** Open for as long as it is on the page. */
export default function Dialog({ title, opener, onClose, children }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const dialog = box.current!;
    dialog.showModal();
    return () => {
      dialog.close();
      opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={box}
      class="dialog"
      aria-labelledby={id}
      onClose={onClose}
      onClick={(event) => event.target === box.current && onClose()}
    >
      <div class="dialog-body">
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
