// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const globals = require('globals');
const budgetark = require('./eslint-rules/budgetark');

module.exports = defineConfig([
  expoConfig,
  {
    // worker/ is a separate project (own package.json, vitest, tsconfig) and is
    // excluded from the app's typecheck too. Root CI never installs its
    // node_modules, so linting it from here fails on unresolved imports.
    ignores: ['node_modules/**', 'coverage/**', 'dist/**', '.expo/**', 'screenshots/**', 'worker/**', 'desktop/build/**', 'desktop/web-dist/**', 'desktop/dist/**', 'desktop/node_modules/**'],
  },
  {
    rules: {
      // The react-hooks v6 compiler-era rules flag the long-standing RN
      // `useRef(new Animated.Value(0)).current` idiom and setState-in-effect
      // patterns used throughout this codebase. Keep them visible as warnings
      // so new code can improve, without blocking CI on ~60 legacy hits.
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react/display-name': 'warn',
      // Literal apostrophes in JSX copy are fine.
      'react/no-unescaped-entities': 'off',
    },
  },
  {
    // CLAUDE.md rules enforced mechanically (see eslint-rules/budgetark.js).
    files: ['App.tsx', 'src/**/*.{ts,tsx,js}'],
    ignores: ['src/**/__tests__/**', 'src/i18n/jestSetup.ts', 'src/crypto/quickCryptoNodeShim.js'],
    plugins: { budgetark },
    rules: {
      // Rule 14: console output only under __DEV__.
      'budgetark/no-console-outside-dev': 'error',
      // Colors come only from useTheme(). Shadows are always black, so
      // shadowColor is exempt.
      'budgetark/no-hex-color': ['error', { allowProperties: ['shadowColor'] }],
      // Rule 1: all persistence goes through encryptedStorage.
      'no-restricted-imports': ['error', {
        paths: [{
          name: '@react-native-async-storage/async-storage',
          message: 'All persistence goes through src/storage/encryptedStorage.ts (CLAUDE.md rule 1).',
        }],
      }],
    },
  },
  {
    // The one sanctioned AsyncStorage importer.
    files: ['src/storage/encryptedStorage.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    // Where hex literals are the point, not a shortcut. Not a precedent: a
    // new component takes colors from useTheme().
    //   theme/          - the palettes themselves
    //   *Background, SynthwaveGrid - ambient theme art, fixed by design
    //   Medal           - bronze/silver/gold are the medal, not the theme
    //   widgets/        - drawn by the Android widget host, outside React
    //                     context, so useTheme() is unavailable
    files: [
      'src/theme/**',
      'src/components/*Background.tsx',
      'src/components/SynthwaveGrid.tsx',
      'src/components/Medal.tsx',
      'src/widgets/**',
    ],
    rules: { 'budgetark/no-hex-color': 'off' },
  },
  {
    // Jest tests legitimately use require() to re-import modules after
    // jest.resetModules()/isolateModules and to grab mocked instances.
    files: ['**/__tests__/**'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    // The Electron shell is linted from here, but its dependencies live in
    // desktop/node_modules, which root CI never installs - so `electron`
    // and `esbuild` cannot be resolved by the import plugin.
    files: ['desktop/**'],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      'import/no-unresolved': ['error', { ignore: ['^electron$', '^esbuild$'] }],
    },
  },
  {
    // Node-run tooling (screenshot/icon generators, release scripts).
    files: ['scripts/**', '*.config.js', 'babel.config.js'],
    languageOptions: {
      globals: globals.node,
    },
  },
]);
