import { useEffect, useState } from "react";
import { Loader2, Mail, MessageCircle, MessageSquare, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { useCanauxNotification, useUpdateCanauxNotification } from "@/hooks/useNotificationPreferences";
import type { CanalNotification } from "@/api/notificationPreferences";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/Chip";
import { messageErreurApi } from "@/lib/erreurApi";

const CANAL_INFO: Record<CanalNotification, { label: string; icon: LucideIcon }> = {
  SMS: { label: "SMS", icon: MessageSquare },
  EMAIL: { label: "E-mail", icon: Mail },
  WHATSAPP: { label: "WhatsApp", icon: MessageCircle },
};

export default function NotificationChannelsSettings() {
  const { data, isLoading } = useCanauxNotification();
  const updateMutation = useUpdateCanauxNotification();
  const [selection, setSelection] = useState<CanalNotification[]>(["SMS"]);

  useEffect(() => {
    if (data?.canaux) setSelection(data.canaux);
  }, [data?.canaux]);

  const toggleCanal = (canal: CanalNotification) => {
    if (data?.canauxMultiplesDisponibles === false) {
      setSelection([canal]);
      return;
    }

    if (selection.includes(canal)) {
      if (selection.length > 1) setSelection(selection.filter((item) => item !== canal));
      return;
    }

    setSelection([...selection, canal]);
  };

  const hasChanged = data ? JSON.stringify([...selection].sort()) !== JSON.stringify([...data.canaux].sort()) : false;

  const handleSave = () => {
    if (selection.length === 0) {
      toast.error("Choisissez au moins un canal de notification.");
      return;
    }

    if (selection.length > 1 && data?.canauxMultiplesDisponibles === false) {
      toast.error("Les notifications sur plusieurs canaux ne sont pas encore disponibles.");
      return;
    }

    updateMutation.mutate(
      { canaux: selection },
      {
        onSuccess: () => toast.success("Canal de notification enregistré."),
        onError: (error) => toast.error(messageErreurApi(error, "Le canal n'a pas pu être enregistré. Réessayez.")),
      },
    );
  };

  return (
    <section aria-labelledby="titre-canaux" className="rounded-card bg-white p-5 lg:p-6">
      <h2 id="titre-canaux" className="mb-4 font-display text-h3 font-bold text-encre">
        Canaux de notification
      </h2>

      {isLoading ? (
        <div className="space-y-3">
          <div className="h-4 w-1/2 animate-pulse rounded bg-filet" />
          <div className="h-10 animate-pulse rounded-control bg-surface" />
        </div>
      ) : (
        <>
          <p className="text-body-m text-texte2">
            Choisissez un canal pour recevoir vos notifications. L'envoi simultané sur plusieurs canaux n'est pas encore disponible.
          </p>

          <div role="group" aria-label="Canaux de notification" className="mt-4 flex flex-wrap gap-2">
            {(data?.canauxDisponibles ?? []).map((canal) => {
              const { label, icon: Icon } = CANAL_INFO[canal];
              return (
                <Chip key={canal} selected={selection.includes(canal)} onClick={() => toggleCanal(canal)} icon={<Icon aria-hidden className="size-4" />}>
                  {label}
                </Chip>
              );
            })}
          </div>

          {data?.canauxMultiplesDisponibles === false && (
            <p className="mt-4 rounded-control bg-soleil-100 p-4 text-body-m text-encre">
              Un seul canal peut être enregistré pour le moment. Aucun frais ne vous sera demandé ici.
            </p>
          )}

          <div className="mt-5 grid sm:justify-end">
            <Button type="button" onClick={handleSave} disabled={!hasChanged || updateMutation.isPending}>
              {updateMutation.isPending && <Loader2 aria-hidden className="animate-spin" />}
              Enregistrer
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
