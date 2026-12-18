import { useState, useEffect, useRef, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { X } from "lucide-react";
import { useLabels, useLedger, type Catalog } from "./model";
import { Directory } from "./Directory";
import { Transactions } from "./Transactions";
import "./ledger.css";
export function Sheet({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { label } = useLabels();
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog ref={dialog} aria-label={title} onCancel={close}>
      <header>
        <h2>{title}</h2>
        <button type="button" aria-label={label("close")} onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export default function Ledger({ section }: { section: string }) {
  const { label } = useLabels();
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let timeout: number;
    const notify = () => {
      setSaved(true);
      clearTimeout(timeout);
      timeout = window.setTimeout(() => setSaved(false), 3000);
    };
    window.addEventListener("ledger-saved", notify);
    return () => {
      window.removeEventListener("ledger-saved", notify);
      clearTimeout(timeout);
    };
  }, []);
  const query = useLedger<Catalog>("catalog");
  return (
    <section className="ledger workspace">
      <h1>{label(section)}</h1>
      {saved && (
        <div className="saved" role="status">
          {label("saved")}
        </div>
      )}
      <nav>
        {["transactions", "accounts", "categories"].map((key) => (
          <NavLink key={key} to={"/" + key}>
            {label(key)}
          </NavLink>
        ))}
      </nav>
      {query.isError ? (
        <button onClick={() => query.refetch()}>{label("retry")}</button>
      ) : !query.data ? (
        <p>{label("loading")}</p>
      ) : section === "transactions" ? (
        <Transactions catalog={query.data} />
      ) : (
        <Directory key={section} section={section} catalog={query.data} />
      )}
    </section>
  );
}
