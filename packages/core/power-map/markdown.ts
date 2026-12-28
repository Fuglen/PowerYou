import { parseTracking, type TrackingYear } from '../tracking/model';
import { parseTasks, type TaskList } from '../tasks/model';
import { isRecord, type MapMonth, type MapYear, parseMonth, parseYear } from './model';

export const taskProperties = ['pip-tasks', 'power-you-tasks'] as const;

function taskProperty(values: Record<string, unknown>) {
	const [current, legacy] = taskProperties;
	if (!(legacy in values)) return current;
	if (current in values) throw new Error('Huskelisten har to opgavelister. Kontrollér filen, før du gemmer.');
	return legacy;
}

interface YamlAdapter {
	getFrontMatterInfo(this: void, content: string): { exists: boolean; frontmatter: string; contentStart: number };
	parseYaml(this: void, content: string): unknown;
	stringifyYaml(this: void, data: Record<string, unknown>): string;
}

export function markdown({ getFrontMatterInfo, parseYaml, stringifyYaml }: YamlAdapter) {
	function frontmatter(content: string) {
		const info = getFrontMatterInfo(content);
		if (!info.exists && /^\uFEFF?---[ \t]*\r?\n/.test(content)) throw new Error('Kalendernotens egenskaber er ikke afsluttet korrekt.');
		let values: unknown = {};
		if (info.exists) {
			try { values = parseYaml(info.frontmatter); }
			catch { throw new Error('Kalendernotens egenskaber kunne ikke læses. Ret YAML-fejlen, før du gemmer.'); }
			const blank = info.frontmatter.split('\n').every(line => !line.trim() || line.trimStart().startsWith('#'));
			if (blank && values == null) values = {};
		}
		if (!isRecord(values)) throw new Error('Kalendernotens egenskaber skal være et objekt.');
		return { values, prefixLength: info.exists ? info.contentStart : content.startsWith('\uFEFF') ? 1 : 0 };
	}

	function readMonth(content: string, month: string): MapMonth {
		return parseMonth(frontmatter(content).values['power-map'], month);
	}

	function changeMonth(content: string, month: string, change: (data: MapMonth) => void) {
		const current = frontmatter(content);
		const data = parseMonth(current.values['power-map'], month);
		change(data);
		current.values['power-map'] = parseMonth(data, month);
		return serialize(content, current);
	}

	function readYear(content: string): MapYear {
		return parseYear(frontmatter(content).values['power-map-year']);
	}

	function changeYear(content: string, change: (data: MapYear) => void) {
		const current = frontmatter(content);
		const data = parseYear(current.values['power-map-year']);
		change(data);
		current.values['power-map-year'] = parseYear(data);
		return serialize(content, current);
	}

	function readTasks(content: string): TaskList {
		const { values } = frontmatter(content);
		return parseTasks(values[taskProperty(values)]);
	}

	function changeTasks(content: string, change: (data: TaskList) => void) {
		const current = frontmatter(content);
		const property = taskProperty(current.values);
		const data = parseTasks(current.values[property]);
		change(data);
		// Keep the dated array readable by versions that require a date on every entry.
		const list = parseTasks(data);
		const inbox = list.tasks.filter(task => !task.start);
		current.values[property] = inbox.length ? { ...list, tasks: list.tasks.filter(task => task.start), inbox } : list;
		return serialize(content, current);
	}

	function serialize(content: string, current: ReturnType<typeof frontmatter>) {
		const newline = content.includes('\r\n') ? '\r\n' : '\n';
		const yaml = stringifyYaml(current.values).trimEnd().replace(/\r?\n/g, newline);
		const prefix = `${content.startsWith('\uFEFF') ? '\uFEFF' : ''}---${newline}${yaml}${newline}---${newline}`;
		return { prefix, prefixLength: current.prefixLength, content: prefix + content.slice(current.prefixLength) };
	}

	function readTracking(content: string, year: string): TrackingYear {
		return parseTracking(frontmatter(content).values['power-tracking'], year);
	}

	function changeTracking(content: string, year: string, change: (data: TrackingYear) => void) {
		const current = frontmatter(content);
		const data = parseTracking(current.values['power-tracking'], year);
		change(data);
		current.values['power-tracking'] = parseTracking(data, year);
		return serialize(content, current);
	}

	return { readMonth, changeMonth, readYear, changeYear, readTasks, changeTasks, readTracking, changeTracking };
}
