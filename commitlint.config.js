export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      [
        'server',
        'client-next',
        'dashboard-expo',
        'edge',
        'shared-schemas',
        'common-ui',
        'db',
        'ci',
        'docs',
      ],
    ],
  },
};
