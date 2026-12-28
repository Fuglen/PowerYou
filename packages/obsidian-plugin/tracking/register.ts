import { MAP_VIEW } from '../power-map/view';
import type PowerYouPlugin from '../main';
import { today } from '../../core/data/dates';
import { TRACKING_VIEW, TrackingView } from './view';
import { SleepSync } from './sleep';

export function registerTracking(plugin: PowerYouPlugin): SleepSync {
	plugin.registerView(TRACKING_VIEW, leaf => new TrackingView(leaf, plugin));
	const open = async () => {
		const workspace = plugin.app.workspace;
		const leaf = workspace.getLeavesOfType(TRACKING_VIEW)[0] ?? workspace.getLeaf('tab');
		await leaf.setViewState({ type: TRACKING_VIEW, active: true, state: { date: today(), mode: 'day' } });
		await workspace.revealLeaf(leaf);
	};
	plugin.addCommand({ id: 'open-power-tracking', name: 'Åbn Power Tracking', callback: () => plugin.run(open) });
	plugin.addRibbonIcon('chart-no-axes-combined', 'Åbn Power Tracking', () => plugin.run(open));
	plugin.registerEvent(plugin.app.workspace.on('active-leaf-change', leaf => {
		if (plugin.settings.trackMap && leaf?.view.getViewType() === MAP_VIEW) plugin.run(() => recordMapVisit(plugin));
	}));
	return sleepSync(plugin);
}

export function sleepSync(plugin: PowerYouPlugin): SleepSync {
	const sync = new SleepSync(plugin.app, plugin.mapStore, (date, patch) => plugin.mapChanges.trigger('tracking-change', date, patch));
	plugin.register(() => sync.reset());
	return sync;
}

export async function recordMapVisit(plugin: PowerYouPlugin): Promise<void> {
	const date = today();
	const store = plugin.mapStore;
	const row = (await store.readTracking(date.slice(0, 4))).days[date] ?? {};
	if (row.map !== undefined || !plugin.settings.trackMap) return;
	await store.saveTracking(date, { map: true }, row);
	plugin.mapChanges.trigger('tracking-change', date, { map: true });
}
