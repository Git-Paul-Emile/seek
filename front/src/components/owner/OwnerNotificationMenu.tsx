import { useId, useState } from "react";
import { Link } from "react-router-dom";
import * as Popover from "@radix-ui/react-popover";
import { Bell, CheckCircle, ChevronRight, TriangleAlert } from "lucide-react";
import { useMarkOwnerOneNotificationRead, useOwnerNotifications } from "@/hooks/useNotificationInApp";
import type { InAppNotification } from "@/api/notificationInApp";
import { formatIlYA } from "@/lib/dates";
import { cn } from "@/lib/utils";

const PAYMENT_TYPES = new Set([
  "RAPPEL_LOYER",
  "ALERTE_RETARD",
  "CONFIRMATION_PAIEMENT",
  "INITIATION_PAIEMENT",
  "PAIEMENT_LOCATAIRE",
  "PAIEMENT_ESPECES_LOCATAIRE",
  "CONFIRMATION_ESPECES_PROPRIETAIRE",
]);
const BAIL_TYPES = new Set(["INVITATION_BAIL", "CONTRAT", "RESILIATION", "FIN_BAIL", "PREAVIS"]);
const TYPES_POSITIFS = new Set(["CONFIRMATION_PAIEMENT", "CONFIRMATION_ESPECES_PROPRIETAIRE", "PAIEMENT_LOCATAIRE", "ANNONCE_VALIDEE"]);
const TYPES_ALERTE = new Set(["ALERTE_RETARD", "RESILIATION", "FIN_BAIL", "ALERTE", "ANNONCE_REJETEE"]);
const LIBELLES: Record<string, string> = {
  RAPPEL_LOYER: "Rappel de loyer",
  CONFIRMATION_PAIEMENT: "Paiement confirmé",
  ALERTE_RETARD: "Loyer en retard",
  INITIATION_PAIEMENT: "Paiement commencé",
  VERIFICATION_LOCATAIRE: "Vérification du locataire",
  PAIEMENT_LOCATAIRE: "Paiement du locataire",
  PREAVIS: "Préavis",
  RESILIATION: "Résiliation",
  FIN_BAIL: "Fin de bail",
  CONTRAT: "Contrat",
  ALERTE: "Alerte",
  INVITATION_BAIL: "Invitation à un bail",
  PAIEMENT_ESPECES_LOCATAIRE: "Paiement en espèces",
  CONFIRMATION_ESPECES_PROPRIETAIRE: "Espèces confirmées",
  ANNONCE_VALIDEE: "Annonce validée",
  ANNONCE_REJETEE: "Annonce rejetée",
  ANNONCE_MODIFIEE: "Annonce modifiée par Seek",
};

function destination(notification: InAppNotification) {
  if (PAYMENT_TYPES.has(notification.type) && notification.bienId) return `/owner/biens/${notification.bienId}/paiements`;
  if (BAIL_TYPES.has(notification.type) && notification.bienId) return `/owner/biens/${notification.bienId}`;
  if (notification.type === "VERIFICATION_LOCATAIRE") return notification.locataireId ? `/owner/locataires/${notification.locataireId}` : "/owner/locataires";
  if (notification.bienId) return `/owner/biens/${notification.bienId}`;
  return "/owner/biens";
}

interface OwnerNotificationMenuProps {
  tone?: "light" | "dark";
}

export function OwnerNotificationMenu({ tone = "light" }: OwnerNotificationMenuProps) {
  const titleId = useId();
  const { data, isLoading } = useOwnerNotifications();
  const { mutate: marquerLue } = useMarkOwnerOneNotificationRead();
  const [open, setOpen] = useState(false);
  const [toutAfficher, setToutAfficher] = useState(false);
  const notifications = data?.notifications ?? [];
  const unreadCount = data?.unreadCount ?? 0;
  const visibles = toutAfficher ? notifications : notifications.slice(0, 5);

  return (
    <Popover.Root open={open} onOpenChange={(nextOpen) => {
      setOpen(nextOpen);
      if (!nextOpen) setToutAfficher(false);
    }}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={unreadCount ? `Notifications, ${unreadCount} non lues` : "Notifications"}
          className={cn(
            "relative flex size-11 shrink-0 items-center justify-center rounded-full transition-colors",
            tone === "dark" ? "bg-white/10 text-white hover:bg-white/20" : "text-encre hover:bg-surface",
          )}
        >
          <Bell aria-hidden className="size-6" strokeWidth={1.75} />
          {unreadCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex min-w-5 items-center justify-center rounded-full bg-soleil px-1 text-caption font-bold text-encre">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-labelledby={titleId}
          className={cn(
            "z-[100] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[18px] border border-filet bg-white text-encre shadow-[0_12px_40px_rgba(12,31,24,0.16)]",
            toutAfficher ? "max-h-[min(82vh,680px)]" : "max-h-[min(60vh,420px)]",
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-filet px-4 py-3">
            <h2 id={titleId} className="font-display text-title font-bold">Notifications</h2>
            {unreadCount > 0 && <span className="rounded-full bg-soleil-100 px-2.5 py-1 text-caption font-semibold">{unreadCount} non lue{unreadCount > 1 ? "s" : ""}</span>}
          </div>

          <div className={cn("hide-scrollbar min-h-0 flex-1 overflow-y-auto", toutAfficher ? "min-h-[45vh]" : "max-h-[min(60vh,420px)]")}>
            {isLoading ? (
              <p className="px-4 py-6 text-center text-body-m text-texte2">Chargement des notifications…</p>
            ) : visibles.length === 0 ? (
              <p className="px-4 py-6 text-center text-body-m text-texte2">Aucune notification pour le moment.</p>
            ) : (
              <ul className="divide-y divide-filet">
                {visibles.map((notification) => {
                  const libelle = LIBELLES[notification.type] ?? notification.type;
                  const Icon = TYPES_ALERTE.has(notification.type) ? TriangleAlert : TYPES_POSITIFS.has(notification.type) ? CheckCircle : Bell;
                  const iconStyle = TYPES_ALERTE.has(notification.type) ? "bg-soleil text-encre" : TYPES_POSITIFS.has(notification.type) ? "bg-baobab-100 text-baobab" : "bg-surface text-encre";
                  return (
                    <li key={notification.id}>
                      <Popover.Close asChild>
                        <Link
                          to={destination(notification)}
                          onClick={() => !notification.lu && marquerLue(notification.id)}
                          className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-surface"
                        >
                          <span aria-hidden className={cn("flex size-9 items-center justify-center rounded-lg", iconStyle)}>
                            <Icon className="size-4" />
                          </span>
                          <span className="min-w-0">
                            <span className={cn("block truncate text-body-m text-encre", notification.lu ? "font-medium" : "font-bold")}>
                              {notification.sujet ?? libelle}
                            </span>
                            <span className="mt-0.5 block line-clamp-2 text-caption text-texte2">{notification.contenu}</span>
                            <span className="mt-1 block text-[11px] text-texte2">{formatIlYA(notification.createdAt)}</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            {!notification.lu && <span aria-label="Non lue" className="size-2 rounded-full bg-soleil" />}
                            <ChevronRight aria-hidden className="size-4 text-texte2" />
                          </span>
                        </Link>
                      </Popover.Close>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-filet p-3">
            {toutAfficher ? (
              <>
                <Popover.Close asChild>
                  <Link to="/owner/notifications" className="rounded-control px-3 py-2 text-body-s font-semibold text-baobab hover:bg-baobab-100">
                    Ouvrir la page complète
                  </Link>
                </Popover.Close>
                <button type="button" onClick={() => setToutAfficher(false)} className="rounded-control px-3 py-2 text-body-s font-semibold text-texte2 hover:bg-surface">
                  Réduire
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setToutAfficher(true)} className="w-full rounded-control px-3 py-2 text-center text-body-m font-semibold text-baobab hover:bg-baobab-100">
                Voir toutes les notifications
              </button>
            )}
          </div>
          <Popover.Arrow className="fill-white" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
