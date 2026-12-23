import { app } from "./app.ts";
import { migrate } from "./db.ts";
import { runWorker } from "./queue.ts";

for (const name of ["DATABASE_URL", "ADMIN_PASSWORD"]) {
  if (!process.env[name]) {
    console.error(`Set ${name} before starting.`);
    process.exit(1);
  }
}

await migrate();
app().listen(Number(process.env.PORT ?? 3001));
void runWorker();
console.log("Back office running");
