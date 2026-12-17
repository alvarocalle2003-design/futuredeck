import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/useProfile";

export default function Account() {
  const { user, profile, reload } = useProfile();
  const [name, setName] = useState("");

  if (!user || !profile) return <p className="p-8">Inicia sesión para ver tu cuenta.</p>;

  const saveName = async () => {
    await supabase.from("profiles").update({ display_name: name }).eq("id", user.id);
    reload();
  };

  const uploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const path = `${user.id}/avatar.png`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
    if (error) return alert(error.message);
    const { data } = supabase.storage.from("avatars").getPublicUrl(path);
    await supabase.from("profiles").update({ avatar_url: data.publicUrl }).eq("id", user.id);
    reload();
  };

  return (
    <main className="max-w-md mx-auto p-8 space-y-4">
      <h1 className="text-2xl font-bold">Mi cuenta</h1>
      {profile.avatar_url && <img src={profile.avatar_url} alt="avatar" className="w-20 h-20 rounded-full" />}
      <input type="file" accept="image/*" onChange={uploadAvatar} />
      <input defaultValue={profile.display_name ?? ""} onChange={(e) => setName(e.target.value)} />
      <button onClick={saveName}>Guardar nombre</button>
      <p>{profile.is_pro ? "Plan Pro: descargas ilimitadas" : `Te quedan ${profile.credits} créditos`}</p>
    </main>
  );
}
