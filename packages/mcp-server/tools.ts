import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { isDateKey, journalRelativePath, legacyRelativePaths, today } from '../core/data/dates';
import { journalTemplate, readReflections, replaceReflections, sections } from '../core/data/reflections';
import { emptyDay, isLegacyTask, sortedEvents } from '../core/power-map/model';
import { appointmentsOn, occursOn, taskDone, tasksOn, type Task } from '../core/tasks/model';
import { overviewDate } from '../core/tasks/overview';
import { sleepMinutes } from '../core/tracking/model';
import { notes, type vault } from './vault';

const day = z.string().refine(isDateKey).describe('YYYY-MM-DD');
const date = day.default(today);
const singleLine = z.string().trim().min(1).regex(/^[^\r\n]+$/);
const line = singleLine.max(200);
const taskFile = 'Huskeliste.md';
const tracking = (key: string) => key.slice(0, 4) + '/Power Tracking.md';
const calendar = (key: string) => journalRelativePath(key).split('/').slice(0, 2).join('/') + '/Power Map.md';

function reflections(source: string, key: string) {
	const blocks = Array.from(source.matchAll(/^```power-you-day[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gm));
	const data = blocks.length === 1 && readReflections(blocks[0]![1]!, key);
	if (!data) throw new Error('Unknown journal');
	return data;
}

function taskInfo(item: Task, key: string) {
	return { id: item.id, title: item.title, date: key || null, time: item.time, project: item.color, done: taskDone(item, key) };
}

function journal(files: ReturnType<typeof vault>, key: string) {
	const current = journalRelativePath(key);
	const old = legacyRelativePaths(key);
	if ([...old, 'Journal/' + current, ...old.map(p => 'Journal/' + p)].some(p => files.read(p) !== undefined)) {
		throw new Error('Migrate in Obsidian first');
	}
	return current;
}

export function dailyOverview(files: ReturnType<typeof vault>, date: string) {
	const list = notes.readTasks(files.read(taskFile) ?? '');
	const month = notes.readMonth(files.read(calendar(date)) ?? '', date.slice(0, 7));
	const selected = month.days[date] ?? emptyDay();
	const row = notes.readTracking(files.read(tracking(date)) ?? '', date.slice(0, 4)).days[date] ?? {};
	const entries = reflections(files.read(journal(files, date)) ?? journalTemplate(date), date);
	const events = sortedEvents([...selected.events, ...appointmentsOn(list, date)]);
	return { date, focus: selected.title, mood: row.mood, sleepMinutes: sleepMinutes(row),
		reflections: Object.fromEntries(sections.map(key => [key, entries[key].length])),
		tasks: tasksOn(list.tasks, date).map(item => taskInfo(item, date)),
		legacyTasks: events.filter(isLegacyTask).map(({ title, done }) => ({ title, done: !!done })),
		appointments: events.filter(item => !isLegacyTask(item)).map(({ title, time, endTime }) => ({ title, time, endTime })) };
}

export function powerYou(files: ReturnType<typeof vault>, writable: boolean) {
	const server = new McpServer({ name: 'poweryou', version: '1.0.0' });
	function tool<T extends z.ZodRawShape>(name: string, description: string, shape: T, readOnly: boolean,
		run: (args: z.output<z.ZodObject<T>>) => unknown) {
		if (!readOnly && !writable) return;
		const inputSchema = z.strictObject(shape);
		server.registerTool<z.ZodRawShape, typeof inputSchema>(name, { description, inputSchema, annotations: { readOnlyHint: readOnly, destructiveHint: false } },
			args => {
				try {
					const result = run(inputSchema.parse(args));
					return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
				} catch {
					return { isError: true, content: [{ type: 'text' as const, text: 'Kontrollér dato, indhold og eventuelle konflikter i PowerYou.' }] };
				}
			});
	}
	const schedule = () => notes.readTasks(files.read(taskFile) ?? '');
	tool('get_daily_overview', 'Dagens fokus, opgaver, aftaler, søvn, morgenform og antal refleksioner. Standard er i dag.', { date }, true, ({ date }) => {
		return dailyOverview(files, date);
	});
	tool('get_tasks', 'Åbne opgaver på tværs af projekter. Vælg evt. en dato eller kun uden dato.', {
		date: day.optional(), undated: z.boolean().optional(),
	}, true, ({ date, undated }) => {
		if (date && undated) throw new Error('Choose a scope');
		const now = today();
		return schedule().tasks.flatMap(item => {
			const key = date ? (occursOn(item, date) ? date : undefined) : overviewDate(item, now);
			return key === undefined || (undated && key) || taskDone(item, key) ? [] : [taskInfo(item, key)];
		});
	});
	tool('create_task', 'Tilføj en enkeltopgave. Udelad dato for en opgave uden dato.', {
		title: line, date: day.optional(), project: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/).optional().describe('Eksisterende projekt-id'),
	}, false, ({ title, date, project }) => {
		const id = randomUUID();
		files.edit(taskFile, '# Huskeliste\n', source => notes.changeTasks(source, list => {
			list.tasks.push({ id, title, time: '', start: date ?? '', repeat: 'once', completed: [],
				...(!date && { done: false }), ...(project && project !== 'none' && { color: project }) });
		}).content);
		return { id };
	});
	tool('complete_task', 'Markér én opgave som udført. Medtag den viste dato for planlagte opgaver.', {
		id: line, date: day.optional(),
	}, false, ({ id, date }) => {
		files.edit(taskFile, '', source => notes.changeTasks(source, list => {
			const item = list.tasks.find(t => t.id === id);
			if (!item || (date ? !occursOn(item, date) : item.start)) throw new Error('Task not found');
			if (!date) item.done = true;
			else if (!taskDone(item, date)) item.completed.push(date);
		}).content);
		return { done: true };
	});
	tool('add_reflection', 'Tilføj brugerens egne ord som taknemmelighed, sejr eller forbedring. Maks. tre pr. kategori.', {
		date, section: z.enum(sections), text: singleLine.max(2000),
	}, false, ({ date, section, text }) => {
		files.edit(journal(files, date), journalTemplate(date), source => {
			const entries = reflections(source, date);
			if (entries[section].includes(text)) return source;
			return replaceReflections(source, date, entries, { ...entries, [section]: [...entries[section], text] });
		});
		return { saved: true };
	});
	tool('set_morning_mood', 'Registrér morgenform i procent, hvis feltet er tomt.', {
		date, mood: z.number().min(0).max(100),
	}, false, ({ date, mood }) => {
		const year = date.slice(0, 4);
		files.edit(tracking(date), '# Power Tracking · ' + year + '\n', source => notes.changeTracking(source, year, data => {
			const row = data.days[date] ??= {};
			if (row.mood !== undefined && row.mood !== mood) throw new Error('Already set');
			row.mood = mood;
		}).content);
		return { saved: true };
	});
	return server;
}
