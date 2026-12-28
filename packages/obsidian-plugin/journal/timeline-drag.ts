import { Component } from 'obsidian';
import { clockTime } from '../tasks/time-fields';
import type { DayEvent } from '../../core/power-map/model';
import { timeMinutes } from './timeline-layout';

type Reschedule = (item: DayEvent, time: string, end?: string) => void;

function slot(start: number, duration: number): number {
	const last = Math.floor((1439 - duration) / 15);
	return Math.max(0, Math.min(last, Math.round(start / 15))) * 15;
}

export class TimelineDrag extends Component {
	private cancel?: () => void;

	constructor(private viewport: HTMLElement, private canvas: HTMLElement, private save: Reschedule) { super(); }

	bind(card: HTMLElement, item: DayEvent): void {
		const start = timeMinutes(item.time);
		const duration = item.endTime ? timeMinutes(item.endTime) - start : 0;
		const commit = (minutes: number) => {
			if (minutes !== start) this.save(item, clockTime(minutes), duration ? clockTime(minutes + duration) : undefined);
		};
		this.registerDomEvent(card, 'keydown', event => {
			if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key) || !(event.target as HTMLElement).closest('button')) return;
			event.preventDefault();
			event.stopPropagation();
			commit(slot(start + (event.key === 'ArrowUp' ? -15 : 15), duration));
		});
		let suppress = false;
		this.registerDomEvent(card, 'click', event => {
			if (suppress && event.detail) {
				event.preventDefault();
				event.stopPropagation();
			}
			suppress = false;
		}, true);
		this.registerDomEvent(card, 'pointerdown', event => {
			const target = event.target as HTMLElement;
			if (event.button !== 0 || !event.isPrimary || target.closest('a, label, input')) return;
			this.cancel?.();
			suppress = false;
			const rect = this.canvas.getBoundingClientRect();
			if (!rect.height) return;
			const grab = (event.clientY - rect.top) / rect.height * 1440 - start;
			const drag = this.addChild(new Component());
			const pointer = event.pointerId;
			target.setPointerCapture(pointer);
			let frame = 0;
			let minutes = start;
			let y = event.clientY;
			const preview = () => {
				const bounds = this.viewport.getBoundingClientRect();
				const canvas = this.canvas.getBoundingClientRect();
				minutes = slot((y - canvas.top) / canvas.height * 1440 - grab, duration);
				card.style.setProperty('--pip-event-start', String(minutes));
				card.setAttribute('data-preview', clockTime(minutes) + (duration ? '–' + clockTime(minutes + duration) : ''));
				const delta = y < bounds.top + 28 ? -8 : y > bounds.bottom - 28 ? 8 : 0;
				if (delta && y >= bounds.top && y <= bounds.bottom) {
					const previous = this.viewport.scrollTop;
					this.viewport.scrollTop += delta;
					if (previous !== this.viewport.scrollTop) frame = window.requestAnimationFrame(preview);
				}
			};
			const cancel = () => {
				this.cancel = undefined;
				this.removeChild(drag);
			};
			this.cancel = cancel;
			drag.register(() => {
				window.cancelAnimationFrame(frame);
				card.toggleClass('is-dragging', false);
				card.removeAttribute('data-preview');
				card.style.setProperty('--pip-event-start', String(start));
				if (target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer);
			});
			drag.registerDomEvent(card, 'pointermove', move => {
				if (move.pointerId !== pointer) return;
				y = move.clientY;
				if (!suppress && Math.abs(y - event.clientY) < 5) return;
				suppress = true;
				card.addClass('is-dragging');
				window.cancelAnimationFrame(frame);
				preview();
			});
			drag.registerDomEvent(card, 'pointerup', up => {
				if (up.pointerId !== pointer) return;
				const { top, bottom, left, right } = this.viewport.getBoundingClientRect();
				cancel();
				if (suppress && up.clientY >= top && up.clientY <= bottom && up.clientX >= left && up.clientX <= right) commit(minutes);
			});
			drag.registerDomEvent(card, 'pointercancel', cancel);
			drag.registerDomEvent(target, 'lostpointercapture', cancel);
			drag.registerDomEvent(card.ownerDocument, 'keydown', key => {
				if (key.key === 'Escape') { key.preventDefault(); cancel(); }
			});
		});
	}
}
