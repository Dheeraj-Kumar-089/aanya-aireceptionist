import app from "./src/app.js";
import { config } from "./src/config/config.js";
import connectDB from "./src/config/db.js";

await connectDB();

app.listen(config.PORT, () => {
  console.log(
    `Aanya backend listening on http://localhost:${config.PORT} (storage=${config.STORAGE_MODE}, ai=${config.AI_PROVIDER})`
  );
});
