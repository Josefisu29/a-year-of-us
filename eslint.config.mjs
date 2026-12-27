import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'src/**/*', 'tests/**/*', 'public/**/*', '*.config.*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
