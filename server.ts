import { createServer } from "node:http";
import next from "next";
import { attachLiveSocket } from "./src/lib/live/attach";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOSTNAME ?? "localhost";

async function main() {
  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  const server = createServer((req, res) => {
    void handle(req, res);
  });

  attachLiveSocket(server, app.getUpgradeHandler());

  server.listen(port, hostname, () => {
    console.log(`Ready on http://${hostname}:${port}`);
  });
}

void main();
