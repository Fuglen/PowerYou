import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDocument, stringify } from 'yaml';
import { markdown } from '../core/power-map/markdown';

export const notes = markdown({
	getFrontMatterInfo(content) {
		const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?$(?:\n)?/m.exec(content);
		if (!match || match.index !== 0) return { exists: false, frontmatter: '', contentStart: 0 };
		return { exists: true, frontmatter: match[1]!, contentStart: match[0].length };
	},
	parseYaml(content) {
		const doc = parseDocument(content);
		if (doc.errors.length || doc.warnings.length) throw new Error('Invalid YAML');
		return doc.toJS({ maxAliasCount: 0 }) as unknown;
	},
	stringifyYaml: data => stringify(data, { lineWidth: 0, compat: 'yaml-1.1' }),
});

// Only fixed filenames and date-derived paths from the tools are accepted.
// One process per volume. Synchronous edits cannot interleave with another tool call.
export function vault(directory: string) {
	const root = realpathSync(directory);
	function path(relative: string) {
		let file = root;
		for (const part of relative.split('/')) {
			if (!part || part.startsWith('.') || part.includes('\\')) throw new Error('Invalid path');
			file = join(file, part);
			if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('Symlink');
		}
		return file;
	}
	function read(relative: string) {
		const file = path(relative);
		const stat = lstatSync(file, { throwIfNoEntry: false });
		if (!stat) return undefined;
		if (!stat.isFile() || stat.size > 8 * 1024 * 1024) throw new Error('Invalid note');
		return readFileSync(file, 'utf8');
	}
	function edit(relative: string, initial: string, change: (source: string) => string) {
		const before = read(relative);
		const next = change(before ?? initial);
		if (next === before) return;
		const file = path(relative);
		const parent = join(file, '..');
		mkdirSync(parent, { recursive: true });
		const temp = join(parent, '.poweryou-' + randomUUID());
		writeFileSync(temp, next, { flag: 'wx', mode: 0o600 });
		try {
			if (read(relative) !== before) throw new Error('Concurrent change');
			renameSync(temp, file);
		} catch (error) {
			unlinkSync(temp);
			throw error;
		}
	}
	return { read, edit };
}
