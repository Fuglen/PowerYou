import type { Component } from 'obsidian';

function containsTarget(element: HTMLElement, target: EventTarget | null): boolean {
	return target !== null && 'nodeType' in target && element.contains(target as Node);
}

/** Keep navigation available without changing Obsidian's editable journal title. */
export function createDateDisclosure(container: HTMLElement, owner: Component, viewEl?: HTMLElement): HTMLElement {
	const details = container.createEl('details', { cls: 'py-journal-disclosure', attr: { lang: 'da' } });
	const summary = details.createEl('summary', {
		text: 'Dato', attr: { 'aria-label': 'Vis datonavigation', 'aria-expanded': 'false' },
	});
	const nav = details.createDiv({ cls: 'py-journal-nav', attr: { lang: 'da', role: 'group', 'aria-label': 'Vælg journal' } });
	let pinned = false;
	let overTitle = false;
	let overPanel = false;
	let hideTimer: number | undefined;
	const cancelHide = (): void => { window.clearTimeout(hideTimer); };
	const setOpen = (open: boolean): void => {
		details.open = open;
		summary.setAttribute('aria-expanded', String(open));
		summary.setAttribute('aria-label', open ? 'Skjul datonavigation' : 'Vis datonavigation');
	};
	const isTitle = (target: EventTarget | null): boolean => !!viewEl &&
		Array.from(viewEl.querySelectorAll<HTMLElement>('.inline-title, .view-header-title')).some(title => containsTarget(title, target));
	const hideLater = (): void => {
		cancelHide();
		hideTimer = window.setTimeout(() => {
			const focused = details.ownerDocument.activeElement;
			if (!pinned && !overTitle && !overPanel && !details.contains(focused) && !isTitle(focused)) setOpen(false);
		}, 250);
	};
	owner.register(cancelHide);
	owner.registerDomEvent(summary, 'click', event => {
		event.preventDefault();
		cancelHide();
		// A click keeps a hovered panel open; a second click closes it.
		pinned = !pinned;
		setOpen(pinned);
	});
	owner.registerDomEvent(details, 'pointerenter', () => { overPanel = true; cancelHide(); });
	owner.registerDomEvent(details, 'pointerleave', () => { overPanel = false; hideLater(); });
	owner.registerDomEvent(details, 'focusin', cancelHide);
	owner.registerDomEvent(details, 'focusout', hideLater);
	owner.registerDomEvent(details, 'keydown', event => {
		if (event.key !== 'Escape' || !details.open) return;
		event.preventDefault();
		event.stopPropagation();
		pinned = false;
		cancelHide();
		setOpen(false);
		summary.focus();
	});
	owner.registerDomEvent(details.ownerDocument, 'pointerdown', event => {
		if (containsTarget(details, event.target) || isTitle(event.target)) return;
		pinned = false;
		setOpen(false);
	});
	if (viewEl) {
		owner.registerDomEvent(viewEl, 'pointerover', event => {
			if (!isTitle(event.target) || event.pointerType === 'touch') return;
			overTitle = true;
			cancelHide();
			setOpen(true);
		});
		owner.registerDomEvent(viewEl, 'pointerout', event => {
			if (!isTitle(event.target) || isTitle(event.relatedTarget)) return;
			overTitle = false;
			hideLater();
		});
		owner.registerDomEvent(viewEl, 'focusin', event => {
			if (isTitle(event.target)) { cancelHide(); setOpen(true); }
		});
		owner.registerDomEvent(viewEl, 'focusout', event => { if (isTitle(event.target)) hideLater(); });
	}
	return nav;
}
