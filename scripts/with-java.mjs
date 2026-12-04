// Ejecuta un comando con Java disponible (lo necesitan los emuladores de Firebase).
// Usa JAVA_HOME si está definido; si no, busca un JDK portátil en ~/tools (carpeta jdk-*),
// así no hace falta instalar Java en el sistema ni tocar variables de entorno globales.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

function findJavaHome() {
  const fromEnv = process.env.JAVA_HOME;
  if (fromEnv && existsSync(join(fromEnv, 'bin'))) return fromEnv;
  const tools = join(homedir(), 'tools');
  if (!existsSync(tools)) return null;
  const jdks = readdirSync(tools).filter((d) => d.startsWith('jdk') && existsSync(join(tools, d, 'bin')));
  return jdks.length ? join(tools, jdks[jdks.length - 1]) : null;
}

const env = { ...process.env };
const javaHome = findJavaHome();
if (javaHome) {
  // en Windows la variable se llama "Path": hay que modificar la clave existente, no crear otra
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  env.JAVA_HOME = javaHome;
  env[pathKey] = join(javaHome, 'bin') + delimiter + (env[pathKey] ?? '');
} else {
  console.warn('⚠ No encontré Java (JAVA_HOME ni ~/tools/jdk-*). Los emuladores de Firebase lo necesitan.');
}

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  console.error('Uso: node scripts/with-java.mjs <comando> [argumentos]');
  process.exit(1);
}
// En Windows los .cmd (firebase, vitest) necesitan shell: se arma una sola línea con los argumentos
// entre comillas, si no "vitest run --config x" llegaría partido en varios argumentos.
const quote = (a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
const child = spawn([cmd, ...args.map(quote)].join(' '), { stdio: 'inherit', env, shell: true });
child.on('exit', (code) => process.exit(code ?? 1));
