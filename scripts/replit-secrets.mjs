// Prints fresh values for the Replit Secrets panel. Run it in the Replit Shell
// (`npm run replit:secrets`), copy each value into Tools → Secrets yourself.
// Nothing is written to disk and nothing leaves the Repl.
import { generateKeyPairSync, randomBytes } from "node:crypto";
// one line: the base64 body of the PKCS#8 key (the server rebuilds the PEM) — survives any secrets panel
const keyB64 = generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
const words = ["mango", "kite", "peacock", "lotus", "monsoon", "tiger", "chai", "river", "comet", "lantern"];
const pick = () => words[randomBytes(1)[0] % words.length];
console.log("=== Replit → Tools → Secrets (copy each value; do not commit) ===\n");
console.log("CLASS_SERVER_PRIVATE_KEY (one line):\n" + keyB64 + "\n");
console.log("MEDIA_SECRET:\n" + randomBytes(32).toString("hex") + "\n");
console.log("DEMO_PASSWORD (one password for all demo accounts, min 10 chars):\n" + `${pick()}-${pick()}-${randomBytes(2).toString("hex")}` + "\n");
