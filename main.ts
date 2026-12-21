// Ring Runner — hand-in program for the flight-game bounty, 20 Dec edition.
//
// When the grader runs this file it empties the output folder, copies the
// static browser game and its screenshots in beside it, and asks the kit
// library to seal everything into dossier.json. That way the judges play
// and read exactly the build that lives in this repository — nothing is
// fetched, nothing is generated on the fly, and two runs agree byte for
// byte. Node standard library only; every path is resolved from this
// file's own location so the working directory never matters.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// /output is a mounted volume in the grader sandbox. Removing the mount
// point itself fails, so clear out its contents one entry at a time and
// leave the directory standing.
mkdirSync(outputDir, { recursive: true });
for (const entry of readdirSync(outputDir)) {
  rmSync(join(outputDir, entry), { recursive: true, force: true });
}

// The two payloads: the playable game and the stills that sell it.
for (const part of ['game', 'screenshots']) {
  const source = join(repoRoot, part);
  if (!existsSync(source)) {
    throw new Error(`Ring Runner hand-in: ${part}/ is missing beside main.ts`);
  }
  cpSync(source, join(outputDir, part), { recursive: true });
}

// Seal the dossier with the kit's own limits: four stills at most, each
// no larger than 256 KiB, and a game folder that stays well inside the
// entry caps. The dossier is a pure function of the copied files, which
// is what makes repeated runs byte-identical.
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(
  `Ring Runner handed in: game/ + screenshots/ copied to ${outputDir}, ` +
  `dossier.json ${dossier.length} bytes.`,
);
