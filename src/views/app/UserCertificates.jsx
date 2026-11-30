import { useEffect, useState } from "react";
import { api, formatINR } from "../../lib/api";
import { Award, Download } from "lucide-react";

export default function UserCertificates() {
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    api
      .get("/me/certificates")
      .then((r) => {
        setRows(r.data || []);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text)]">
          Certificates
        </h1>
        <p className="text-sm text-[var(--muted)] mt-1">
          Your verified achievements — share them or download a copy.
        </p>
      </div>

      {!loaded ? (
        <div className="card-panel p-8 text-center text-[var(--muted)]">Loading…</div>
      ) : rows.length ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {rows.map((c, i) => (
            <div
              key={c.id || i}
              className="card-panel overflow-hidden"
              data-testid={`user-cert-${i}`}
            >
              {c.image_url && (
                <img
                  src={c.image_url}
                  alt={`${c.plan || "Funded trader"} payout certificate`}
                  loading="lazy"
                  decoding="async"
                  className="w-full aspect-square object-cover"
                />
              )}
              <div className="p-5 flex items-start justify-between gap-3">
                <div>
                  <div className="font-display text-lg font-semibold text-[var(--text)]">
                    {c.plan || "Certificate"}
                  </div>
                  <div className="text-xs font-mono text-[var(--muted-2)] mt-1">
                    {formatINR(c.amount)} · {c.payout_date}
                  </div>
                </div>
                {c.image_url && (
                  <a
                    href={c.image_url}
                    download={`indifunded-certificate-${c.id || i + 1}.png`}
                    className="btn-ghost rounded-lg px-2.5 py-1.5 text-xs inline-flex items-center gap-1 shrink-0"
                    aria-label={`Download ${c.plan || "certificate"}`}
                  >
                    <Download size={12} /> Save
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card-panel p-12 text-center">
          <Award className="mx-auto text-[var(--muted-2)]" size={38} />
          <div className="font-display text-xl font-semibold text-[var(--text)] mt-4">
            No certificates yet
          </div>
          <p className="text-sm text-[var(--muted)] mt-2 max-w-md mx-auto">
            Pass a challenge phase or complete a payout and your verified certificate will be issued
            here automatically.
          </p>
        </div>
      )}
    </div>
  );
}
