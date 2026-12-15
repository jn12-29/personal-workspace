import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { X } from "lucide-react";
import { diffWordsWithSpace } from "diff";

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-dialog-focus]")?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={title}
    >
      <header>
        <h2>{title}</h2>
        <button className="icon" aria-label="关闭" onClick={close}>
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Diff({ before, after }: { before: string; after: string }) {
  return (
    <div className="diff">
      {diffWordsWithSpace(before, after).map((p, i) =>
        p.added ? (
          <ins key={i}>{p.value}</ins>
        ) : p.removed ? (
          <del key={i}>{p.value}</del>
        ) : (
          <span key={i}>{p.value}</span>
        ),
      )}
    </div>
  );
}

type Ask = (action: string, message: string) => Promise<boolean>;
const Confirmation = createContext<Ask | null>(null);
export const useConfirm = () => useContext(Confirmation)!;

export function Confirmations({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<{
    action: string;
    message: string;
    resolve: (answer: boolean) => void;
  }>();
  const ask: Ask = (action, message) =>
    new Promise((resolve) => setPending({ action, message, resolve }));
  function finish(answer: boolean) {
    pending?.resolve(answer);
    setPending(undefined);
  }
  return (
    <Confirmation value={ask}>
      {children}
      {pending && (
        <Modal title={pending.action} close={() => finish(false)}>
          <p>{pending.message}</p>
          <div className="actions confirm-actions">
            <button data-dialog-focus onClick={() => finish(false)}>
              取消
            </button>
            <button className="confirm-action" onClick={() => finish(true)}>
              {pending.action}
            </button>
          </div>
        </Modal>
      )}
    </Confirmation>
  );
}
