import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from "recharts";
import { formatFcfa } from "@/lib/fcfa";

export interface PointMensuel {
  mois: string;
  label: string;
  montant: number;
  count?: number;
}

function InfobulleEvolution({ active, payload, label }: TooltipProps<number, string>) {
  const point = payload?.[0]?.payload as PointMensuel | undefined;
  if (!active || !point) return null;

  return (
    <div className="rounded-xl border border-filet bg-white px-3 py-2 shadow-[0_4px_16px_rgba(12,31,24,0.08)]">
      <p className="text-caption font-semibold text-encre">{point.label || label}</p>
      <p className="mt-1 text-body-m font-bold text-baobab">{formatFcfa(point.montant)}</p>
      {point.count !== undefined && <p className="text-caption text-texte2">{point.count} paiement{point.count > 1 ? "s" : ""}</p>}
    </div>
  );
}

/** Courbe pour suivre une valeur monétaire dans le temps. */
export function EvolutionMensuelle({ data, hauteur = 240 }: { data: PointMensuel[]; hauteur?: number }) {
  const maximum = Math.max(...data.map(({ montant }) => montant), 0);
  const diviseur = maximum >= 1_000_000 ? 1_000_000 : maximum >= 1_000 ? 1_000 : 1;
  const unite = diviseur === 1_000_000 ? "en millions de FCFA" : diviseur === 1_000 ? "en milliers de FCFA" : "en FCFA";
  const points = data.map((point) => ({ ...point, valeur: point.montant / diviseur }));

  if (maximum === 0 || data.length === 0) return null;

  return (
    <figure aria-label="Évolution mensuelle des montants">
      <figcaption className="mb-1 text-right text-caption text-texte2">{unite}</figcaption>
      <div className="w-full" style={{ height: hauteur }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#E3EFE9" />
            <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={12} tick={{ fill: "#64748B", fontSize: 12 }} />
            <YAxis
              width={48}
              domain={[0, "auto"]}
              tickFormatter={(valeur: number) => valeur.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#64748B", fontSize: 12 }}
            />
            <Tooltip
              content={<InfobulleEvolution />}
            />
            <Line
              type="monotone"
              dataKey="valeur"
              name="Montant"
              stroke="#0A5C43"
              strokeWidth={2.5}
              dot={{ r: 3, fill: "#FFFFFF", stroke: "#0A5C43", strokeWidth: 2 }}
              activeDot={{ r: 5, fill: "#FFC233", stroke: "#0A5C43", strokeWidth: 2 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
