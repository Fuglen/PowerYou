import { TimelineDrag } from './timeline-drag';
import { clockTime } from '../tasks/time-fields';
import { locationLink } from '../power-map/location';
import { Component } from 'obsidian';
import { today } from '../../core/data/dates';
import { applyColor, type MapColor } from '../power-map/colors';
import type { DayEvent } from '../../core/power-map/model';
import { layoutEvents } from './timeline-layout';

export class DayTimeline extends Component {
	constructor(private parent: HTMLElement, private date: string, private events: DayEvent[], private colors: MapColor[],
		private scrollTop: number | undefined, private renderTitle: (card: HTMLElement, event: DayEvent) => boolean,
		private createAt: (event: MouseEvent, time?: string) => void,
		private reschedule: (event: DayEvent, time: string, end?: string) => void) { super(); }

	onload(): void {
		const viewport = this.parent.createDiv({ cls: 'pip-day-timeline', attr: {
			'data-day-timeline': '', tabindex: '0', role: 'region', 'aria-label': 'Dagens tidslinje',
		} });
		const canvas = viewport.createDiv('pip-day-hours');
		this.registerDomEvent(viewport, 'contextmenu', event => {
			const { top, height } = canvas.getBoundingClientRect();
			const y = event.clientY - top;
			if (!height || y < 0 || y >= height || event.target === viewport) {
				this.createAt(event);
				return;
			}
			const minutes = Math.floor(y / height * 96) * 15;
			this.createAt(event, clockTime(minutes));
		});
		for (let hour = 0; hour < 24; hour++) {
			const row = canvas.createDiv({ cls: 'pip-day-hour', attr: { 'aria-hidden': 'true' } });
			row.createSpan({ text: `${String(hour).padStart(2, '0')}:00` });
		}
		const layer = canvas.createDiv({ cls: 'pip-day-timed-events', attr: { role: 'list', 'aria-label': 'Dagens aftaler' } });
		const items = layoutEvents(this.events);
		const drag = this.addChild(new TimelineDrag(viewport, canvas, this.reschedule));
		for (const { event, start, end, column, columns } of items) {
			const color = this.colors.find(color => color.id === event.color);
			const card = layer.createDiv({ cls: 'pip-day-time-block', attr: { role: 'listitem', 'data-day-event': event.id } });
			const task = this.renderTitle(card, event);
			drag.bind(card, event);
			const time = task ? event.time : event.endTime ? `${event.time}–${event.endTime}` : `${event.time} · uden sluttid`;
			const description = `${event.title}, ${time}${color ? `, ${color.name}` : ''}`;
			card.setAttribute('title', description);
			card.setAttribute('aria-label', description);
			applyColor(card, color);
			card.toggleClass('is-short', end - start < 27);
			// Event positions are runtime data; styles.css owns the time scale and column layout.
			card.style.setProperty('--pip-event-start', String(start));
			card.style.setProperty('--pip-event-duration', String(end - start));
			card.style.setProperty('--pip-event-column', String(column));
			card.style.setProperty('--pip-event-columns', String(columns));
			locationLink(card, event.location, event.issue);
			card.createEl('time', { text: time, attr: { datetime: `${this.date}T${event.time}` } });
		}
		const marker = canvas.createDiv({ cls: 'pip-day-now', attr: { role: 'img' } });
		const updateNow = (): void => {
			marker.hidden = this.date !== today();
			if (marker.hidden) return;
			const now = new Date();
			marker.style.setProperty('--pip-now-minute', String(now.getHours() * 60 + now.getMinutes()));
			marker.setAttribute('aria-label', `Klokken er ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
		};
		updateNow();
		this.registerInterval(window.setInterval(updateNow, 60000));
		const frame = window.requestAnimationFrame(() => {
			const now = new Date();
			const minute = this.date === today() ? now.getHours() * 60 + now.getMinutes() : items[0]?.start ?? 8 * 60;
			viewport.scrollTop = this.scrollTop ?? Math.max(0, (minute - 60) * canvas.clientHeight / 1440);
		});
		this.register(() => window.cancelAnimationFrame(frame));
	}
}
