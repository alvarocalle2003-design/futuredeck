import { supabase } from "@/integrations/supabase/client";

const PLANS = [
  { id: "pack10", label: "10 créditos", credits: 10, amount: 500, plan: "credits" },
  { id: "pack50", label: "50 créditos", credits: 50, amount: 1900, plan: "credits" },
  { id: "pro", label: "Pro (de por vida)", credits: 0, amount: 4900, plan: "pro" },
];

export default function Pricing() {
  const buy = async (p: (typeof PLANS)[number]) => {
    const { data, error } = await supabase.functions.invoke("create-checkout", {
      body: { credits: p.credits, amount: p.amount, plan: p.plan },
    });
    if (error) return alert("Inicia sesión para comprar");
    window.location.href = data.url;
  };

  return (
    <main className="max-w-3xl mx-auto p-8 grid grid-cols-3 gap-4">
      {PLANS.map((p) => (
        <div key={p.id} className="border rounded p-4">
          <h2 className="font-bold">{p.label}</h2>
          <p>{(p.amount / 100).toFixed(2)} €</p>
          <button onClick={() => buy(p)}>Comprar</button>
        </div>
      ))}
    </main>
  );
}
