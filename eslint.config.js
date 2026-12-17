import tseslint from 'typescript-eslint'

export default [
	...tseslint.configs.recommended,
	{
		files: ['**/*.ts'],
		rules: {
			indent: ['error', 'tab'],
			'linebreak-style': ['error', 'unix'],
			quotes: ['error', 'single'],
			semi: ['error', 'never'],
		},
	},
]
