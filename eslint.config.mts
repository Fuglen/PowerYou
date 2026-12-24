import obsidianmd from 'eslint-plugin-obsidianmd';
import globals from 'globals';
import { globalIgnores, defineConfig } from 'eslint/config';

export default defineConfig(
	globalIgnores([
		'node_modules',
		'tests/**/*.mjs',
		'dist',
		'esbuild.config.mjs',
		'version-bump.mjs',
		'versions.json',
		'main.js',
		'package.json',
		'package-lock.json',
		'tsconfig.json',
	]),
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: ['eslint.config.mts', 'manifest.json'],
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.json'],
			},
		},
	},
	...obsidianmd.configs.recommended,
	{
		files: ['src/settings.ts'],
		rules: {
			// The installed public API is 1.12.3; declarative settings are not exposed yet.
			'obsidianmd/settings-tab/prefer-setting-definitions': 'off',
		},
	},
	{
		rules: {
			'obsidianmd/ui/sentence-case': ['warn', { brands: ['Obsidian', 'PowerYou', 'Power Map', 'Power Tracking', 'Home Assistant', 'Health Connect', 'Google Maps', 'ZenQuotes', 'Forgejo', 'Outlook', 'Microsoft', 'Microsoft Graph', 'Twitch', 'Discord', 'Entra', 'Power Map-projekter'] }],
		},
	},
);
