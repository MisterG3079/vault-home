import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores(['node_modules', 'main.js', 'build.mjs']),
  ...obsidianmd.configs.recommended,
  {
    files: ['src/**/*.ts'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      ...obsidianmd.ruleConfigs.recommendedTypeChecked,
      '@typescript-eslint/no-misused-promises': 'off',
    },
  },
]);
