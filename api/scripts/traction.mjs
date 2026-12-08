#!/usr/bin/env node
// Writes the pm-AMM traction table from a chain read, for the proof page.
//
//   cd api && npm run traction:table            # writes /downloads/traction-table.md
//   npm run traction:table -- ./somewhere.md
//
// Every number in the file comes from the read this run performed, and the file
// carries the slot it was read at. Nothing is cached from a previous run.
import { writeFileSync } from 'node:fs';
import tractionModule from '../src/traction.js';

const { tractionTable, markdown } = tractionModule;
const out = process.argv[2] || '/downloads/traction-table.md';

const table = await tractionTable();
const text = markdown(table);
writeFileSync(out, text, 'utf8');
console.log(text);
console.log(`\nwrote ${out} (slot ${table.slot}, read ${table.chainReadAt})`);
