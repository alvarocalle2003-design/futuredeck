import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/useProfile";

const ADMIN_EMAILS = ["marta@cartelia.app"];

export default function Admin() {
  const { user } = useProfile();
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [result, setResult] = useState("");

  if (!user || !ADMIN_EMAILS.includes(user.email ?? "")) return <p className="p-8">No autorizado</p>;

  const send = async () => {
    const { data, error } = await supabase.functions.invoke("send-announcement", { body: { subject, html } });
    setResult(error ? error.message : `Enviado a ${data.sent} usuarios`);
  };

  return (
    <main className="max-w-2xl mx-auto p-8 space-y-3">
      <h1 className="text-2xl font-bold">Enviar anuncio a todos los usuarios</h1>
      <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Asunto" />
      <textarea value={html} onChange={(e) => setHtml(e.target.value)} rows={12} placeholder="<h1>Novedades</h1>…" />
      <button onClick={send}>Enviar</button>
      {result && <p>{result}</p>}
    </main>
  );
}
