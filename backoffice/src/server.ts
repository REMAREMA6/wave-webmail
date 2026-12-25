import { app } from "./app.ts";
import { migrate } from "./db.ts";
import { runWorker } from "./queue.ts";

if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL before starting.");
  process.exit(1);
}
if (!process.env.ADMIN_PASSWORD) console.warn("ADMIN_PASSWORD is not set: the back office is open to anyone with the link.");

await migrate();
app().listen(Number(process.env.PORT ?? 3001));
void runWorker();
console.log("Back office running");
