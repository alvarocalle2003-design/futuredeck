import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";

export default function PaymentSuccess() {
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      if (params.get("plan") === "pro") {
        await supabase.from("profiles").update({ is_pro: true }).eq("id", user.id);
      } else {
        await supabase.rpc("add_credits", { user_id: user.id, amount: Number(params.get("credits")) });
      }
      setDone(true);
    })();
  }, []);

  return (
    <main className="p-8 text-center">
      <h1 className="text-2xl font-bold">{done ? "¡Pago completado!" : "Procesando…"}</h1>
      <Link to="/">Volver a las plantillas</Link>
    </main>
  );
}
