import { getFrontMatterInfo, parseYaml, stringifyYaml } from 'obsidian';
import { markdown } from '../../core/power-map/markdown';

export const { readMonth, changeMonth, readYear, changeYear, readTasks, changeTasks, readTracking, changeTracking } =
	markdown({ getFrontMatterInfo, parseYaml, stringifyYaml });
