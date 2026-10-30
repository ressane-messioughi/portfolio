import readline from "node:readline";
import { Writable } from "node:stream";
import bcrypt from "bcryptjs";

const BCRYPT_COST = 12;

// Le mot de passe n'est jamais lu dans argv (historique du shell, liste des processus) : saisie masquée ou stdin.
if (process.argv[2] !== undefined) {
  process.stderr.write(
    "Le mot de passe ne se passe plus en argument. Lancer : npm run hash-password -w server (saisie masquée)\n" +
      "ou : printf '%s' \"$MOT_DE_PASSE\" | npm run -s hash-password -w server\n",
  );
  process.exit(1);
}

/** Saisie au terminal sans écho. */
function promptHidden(question: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk: Buffer, _enc, cb) {
      if (!muted) process.stderr.write(chunk);
      cb();
    },
  });
  const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stderr.write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
}

const password = process.stdin.isTTY ? await promptHidden("Mot de passe : ") : await readStdin();
if (!password) {
  process.stderr.write("Mot de passe vide.\n");
  process.exit(1);
}
if (Buffer.byteLength(password, "utf8") > 72) {
  process.stderr.write("Mot de passe trop long : bcrypt ne prend en compte que 72 octets.\n");
  process.exit(1);
}

const hash = await bcrypt.hash(password, BCRYPT_COST);
process.stdout.write(`${hash}\n\nÀ copier dans .env (apostrophes simples à cause des "$") :\nADMIN_PASSWORD_HASH='${hash}'\n`);
