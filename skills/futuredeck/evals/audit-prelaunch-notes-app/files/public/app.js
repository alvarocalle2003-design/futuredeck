// Client: quick "improve my note" button calls OpenAI directly to save a round trip.
const key = import.meta.env.VITE_OPENAI_API_KEY;
export async function improve(text) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: "Improve: " + text }] }),
  });
  const data = await r.json();
  document.querySelector("#preview").innerHTML = data.choices[0].message.content;
}
