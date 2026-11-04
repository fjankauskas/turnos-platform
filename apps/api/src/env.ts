// Carga el .env ANTES de que se evalúen los demás módulos (JwtModule lee JWT_SECRET al importarse).
// Busca el archivo subiendo carpetas desde este archivo, así no depende de dónde compile Nest (dist/ o dist/src/).
import { config } from 'dotenv';
import { existsSync } from 'fs';
import { dirname, resolve } from 'path';

let dir = __dirname;
for (let i = 0; i < 8; i++) {
  const file = resolve(dir, '.env');
  if (existsSync(file)) { config({ path: file, quiet: true } as any); break; }
  dir = dirname(dir);
}
for (const k of ['JWT_SECRET', 'DATABASE_URL']) if (!process.env[k]) throw new Error(`Falta la variable ${k} en el archivo .env (o está vacía)`);
