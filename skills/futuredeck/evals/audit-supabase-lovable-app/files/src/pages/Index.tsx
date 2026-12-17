import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/useProfile";

type Product = { id: string; slug: string; name: string; description: string | null; preview_url: string; category: string };

export default function Index() {
  const { user, profile, reload } = useProfile();
  const [products, setProducts] = useState<Product[]>([]);
  const [email, setEmail] = useState("");
  const [newsletterMsg, setNewsletterMsg] = useState("");

  useEffect(() => {
    supabase
      .from("products")
      .select("id, slug, name, description, preview_url, category")
      .eq("active", true)
      .order("created_at", { ascending: false })
      .then(({ data }) => setProducts(data ?? []));
  }, []);

  const download = async (productId: string) => {
    if (!user) return (window.location.href = "/auth");
    const { data, error } = await supabase.rpc("spend_credit", { p_product_id: productId });
    if (error) return alert(error.message === "no credits left" ? "No te quedan créditos" : error.message);
    window.open(data as string, "_blank");
    reload();
  };

  const subscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data: existing } = await supabase.from("newsletter_subscribers").select("id").eq("email", email).maybeSingle();
    if (existing) return setNewsletterMsg("¡Ya estabas suscrito!");
    const { error } = await supabase.from("newsletter_subscribers").insert({ email });
    setNewsletterMsg(error ? "Algo ha fallado, inténtalo de nuevo" : "¡Gracias por suscribirte!");
  };

  return (
    <main className="max-w-5xl mx-auto p-6">
      <header className="flex justify-between items-center">
        <h1 className="text-3xl font-bold">Cartelia</h1>
        <nav className="space-x-4">
          <Link to="/pricing">Precios</Link>
          {user ? <Link to="/account">{profile?.is_pro ? "Pro" : `${profile?.credits ?? 0} créditos`}</Link> : <Link to="/auth">Entrar</Link>}
        </nav>
      </header>

      <section className="grid grid-cols-3 gap-4 mt-8">
        {products.map((p) => (
          <article key={p.id} className="border rounded p-3">
            <img src={p.preview_url} alt={p.name} />
            <h2 className="font-semibold">{p.name}</h2>
            <p className="text-sm">{p.description}</p>
            <button onClick={() => download(p.id)}>Descargar (1 crédito)</button>
          </article>
        ))}
      </section>

      <form onSubmit={subscribe} className="mt-12">
        <h3>Novedades cada mes</h3>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@email.com" />
        <button type="submit">Suscribirme</button>
        {newsletterMsg && <p>{newsletterMsg}</p>}
      </form>
    </main>
  );
}
