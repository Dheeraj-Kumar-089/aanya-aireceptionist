// server/test-chat.js
const BASE_URL = "http://localhost:3001";

async function sendChat(sessionId, message) {
  const res = await fetch(`${BASE_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, message }),
  });
  return res.json();
}

async function run() {
  const health = await (await fetch(`${BASE_URL}/health`)).json();
  console.log("Health:", health);

  console.log("\n1. Ramesh Turn 1:", await sendChat("ramesh-1", "I have had a fever and cough for two days."));
  console.log("\n2. Ramesh Turn 2:", await sendChat("ramesh-1", "No chest pain or trouble breathing. Can you book me for today?"));
  console.log("\n3. Emergency:", await sendChat("ramesh-1", "Wait, now I have chest pain and I can't breathe."));
  console.log("\n4. Ambulance:", await sendChat("test-amb", "Please send an ambulance right now."));
  console.log("\n5. Human request:", await sendChat("test-hum", "Can I speak to a real person?"));
}

run().catch(console.error);