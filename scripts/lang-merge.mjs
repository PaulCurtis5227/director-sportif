/*
 * Director Sportif — merge a reviewer's phrase file into a language (docs/PLAN.md §40 step 3).
 *   node scripts/lang-merge.mjs <director-sportif-es-YYYY-MM-DD.json> [more files…] [--reviewed]
 * The file comes from the Experimental tab's "Save my changes to a file". Rewrites pages/src/lang/<lang>.mjs in the
 * phrase table's order, prints what changed and what was skipped. --reviewed marks the language reviewed (STATUS).
 * Not part of the release (scripts/ is left out).
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const reviewed = args.includes('--reviewed');
const files = args.filter(a => !a.startsWith('--'));
if (!files.length) {
    console.error('usage: node scripts/lang-merge.mjs <phrases file.json>… [--reviewed]');
    process.exit(2);
}
const {PHRASES, LANGS, mergePhrases, languageCode} = await import(pathToFileURL(path.join(root, 'pages/src/i18n.mjs')).href);

/* A JS string literal in single quotes. */
export const quote = s => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

const byLang = new Map(), names = new Map();
const constName = lang => lang.toUpperCase().replace(/-/g, '_');
for (const f of files) {
    const file = JSON.parse(fs.readFileSync(f, 'utf8'));
    const lang = languageCode(file && file.lang);
    if (!lang || lang === 'en') {
        console.error(`${f}: no language code in the file (${file && file.lang})`);
        process.exit(1);
    }
    // a rider's own language (the Experimental tab's "My own language…"): a new phrases file, started empty
    const shipped = LANGS[lang] && LANGS[lang].phrases && !LANGS[lang].custom ? LANGS[lang].phrases : {};
    if (!LANGS[lang] || LANGS[lang].custom) names.set(lang, String(file.name || lang).slice(0, 40));
    const now = byLang.get(lang) || shipped;
    const r = mergePhrases(now, file);
    console.log(`${path.basename(f)} (${lang}, DS ${file.ds || '?'}, ${file.at || '?'}): ${r.applied.length} applied, ${r.skipped.length} skipped`);
    for (const a of r.applied) console.log(`  ${a.id}: ${a.was ?? '(none)'} -> ${a.now}`);
    for (const s of r.skipped) console.log(`  SKIPPED ${s.id}: ${s.why}`);
    byLang.set(lang, r.phrases);
}
for (const [lang, phrases] of byLang) {
    const target = path.join(root, `pages/src/lang/${lang}.mjs`);
    const isNew = !fs.existsSync(target);
    const head = isNew ? `/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * ${names.get(lang) || lang} (${lang}) for the phrase table (i18n.mjs PHRASES ids). A string, or {screen, say} when the
 * voice says other words than the tile. Started from a rider's own translation (the Experimental tab's "My own
 * language…"); fixes come back through the review list's export and scripts/lang-merge.mjs, which rewrites this file.
 */
` : (() => { const old = fs.readFileSync(target, 'utf8'); return old.slice(0, old.indexOf('export const STATUS')); })();
    const status = reviewed ? 'reviewed' : (LANGS[lang] && !LANGS[lang].custom && LANGS[lang].status) || 'draft';
    const val = v => (typeof v === 'string' ? quote(v) : `{${Object.entries(v).map(([k, x]) => `${k}: ${quote(x)}`).join(', ')}}`);
    const lines = PHRASES.filter(e => phrases[e.id] != null).map(e => `    ${quote(e.id)}: ${val(phrases[e.id])},`);
    fs.writeFileSync(target, `${head}export const STATUS = ${quote(status)};\nexport const ${constName(lang)} = {\n${lines.join('\n')}\n};\n`);
    console.log(`wrote ${path.relative(root, target)} (${lines.length} phrases, status ${status})`);
    if (isNew || !LANGS[lang] || LANGS[lang].custom) {
        console.log(`NEW LANGUAGE: register it in pages/src/i18n.mjs:
  import {${constName(lang)}, STATUS as ${constName(lang)}_STATUS} from './lang/${lang}.mjs';
  LANGS: ${quote(lang)}: {label: ${quote(names.get(lang) || lang)}, voice: ${quote(lang)}, phrases: ${constName(lang)}, status: ${constName(lang)}_STATUS},
  and add it to the Language choice in pages/meters-settings.html.`);
    }
}
