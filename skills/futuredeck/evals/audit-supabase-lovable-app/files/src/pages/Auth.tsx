import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";

export default function Auth() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } =
      mode === "login"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/` } });
    if (error) return setError(error.message);
    navigate("/");
  };

  return (
    <form onSubmit={submit} className="max-w-sm mx-auto p-8 space-y-3">
      <h1 className="text-2xl font-bold">{mode === "login" ? "Entrar" : "Crear cuenta"}</h1>
      <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" type="email" />
      <input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Contraseña" type="password" />
      {error && <p className="text-red-600">{error}</p>}
      <button type="submit">{mode === "login" ? "Entrar" : "Registrarme"}</button>
      <button type="button" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
        {mode === "login" ? "¿No tienes cuenta?" : "Ya tengo cuenta"}
      </button>
    </form>
  );
}
