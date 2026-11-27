import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { envoyerDemandeContactAnnonce } from "@/api/bien";
import type { Bien } from "@/api/bien";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function AnnonceContactForm({ bien }: { bien: Bien }) {
  const [nom, setNom] = useState("");
  const [telephone, setTelephone] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const mutation = useMutation({
    mutationFn: () => envoyerDemandeContactAnnonce(bien.id, {
      nom: nom.trim(),
      telephone: telephone.trim(),
      ...(email.trim() ? { email: email.trim() } : {}),
      message: message.trim(),
    }),
    onSuccess: () => {
      setNom("");
      setTelephone("");
      setEmail("");
      setMessage("");
      toast.success("Votre demande a été transmise au propriétaire.");
    },
    onError: () => toast.error("Votre demande n'a pas pu être envoyée. Réessayez."),
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    mutation.mutate();
  };

  return (
    <section aria-labelledby="annonce-contact-form-title" className="rounded-sheet border border-filet bg-white p-5 lg:p-6">
      <h2 id="annonce-contact-form-title" className="text-h3 font-bold text-encre">Contacter le propriétaire</h2>
      <p className="mt-2 text-body-m text-texte2">Laissez vos coordonnées et votre message. Le propriétaire vous répondra directement.</p>
      <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Votre nom">
            <Input value={nom} onChange={(event) => setNom(event.target.value)} autoComplete="name" required maxLength={100} />
          </FormField>
          <FormField label="Téléphone">
            <Input value={telephone} onChange={(event) => setTelephone(event.target.value)} type="tel" autoComplete="tel" required maxLength={24} />
          </FormField>
        </div>
        <FormField label="E-mail" hint="(facultatif)">
          <Input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" maxLength={254} />
        </FormField>
        <FormField label="Votre message">
          <Textarea value={message} onChange={(event) => setMessage(event.target.value)} required minLength={10} maxLength={2000} />
        </FormField>
        <Button type="submit" disabled={mutation.isPending || !nom.trim() || !telephone.trim() || message.trim().length < 10}>
          {mutation.isPending ? "Envoi en cours…" : "Envoyer ma demande"}
        </Button>
      </form>
    </section>
  );
}
