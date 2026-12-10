/** Permission catalogue and seeded role mapping (api-design §1.1). Admins can edit mappings later. */
export const PERMISSIONS: [code: string, description: string][] = [
  ['ideas:create', 'Submit ideas'],
  ['ideas:read', 'Read ideas visible under the visibility policy'],
  ['ideas:read_all', 'Read every non-draft idea'],
  ['ideas:link', 'Link related ideas'],
  ['ideas:merge', 'Merge duplicate ideas'],
  ['comments:create', 'Comment on visible ideas'],
  ['comments:reviewers_only', 'Read and write reviewers-only comments'],
  ['reviews:perform', 'Review assigned ideas'],
  ['reviews:assign', 'Assign reviewers'],
  ['decisions:make', 'Record committee decisions'],
  ['implementation:assign', 'Create and cancel implementation projects'],
  ['implementation:manage', 'Manage own implementation projects'],
  ['impact:record', 'Record impact measurements'],
  ['analytics:view', 'View organisation-wide analytics'],
  ['ai:evaluate', 'Preview, start and retry AI evaluations'],
  ['ai:classify', 'Correct idea categories'],
  ['ai:execution_details', 'See models, attempts and timings'],
  ['admin:ai_agents', 'Manage AI agents'],
  ['admin:ai_models', 'Manage AI providers and models'],
  ['admin:ai_categories', 'Manage idea categories'],
  ['admin:users', 'Manage users'],
  ['admin:roles', 'Manage roles and permissions'],
  ['admin:departments', 'Manage departments'],
  ['admin:config', 'Manage evaluation and workflow settings'],
  ['audit:read', 'Read the audit log'],
];

const EMP = ['ideas:create', 'ideas:read', 'ideas:link', 'comments:create'];
export const ROLES: { code: string; name: string; description: string; permissions: string[] }[] = [
  { code: 'EMPLOYEE', name: 'Employee', description: 'Submit and follow ideas', permissions: EMP },
  {
    code: 'REVIEWER', name: 'Reviewer', description: 'Review assigned ideas',
    permissions: ['comments:reviewers_only', 'reviews:perform', 'analytics:view', 'ai:evaluate', 'ai:classify', 'ai:execution_details'],
  },
  {
    code: 'COMMITTEE', name: 'Innovation committee', description: 'Decide on reviewed ideas',
    permissions: ['ideas:read_all', 'ideas:merge', 'comments:reviewers_only', 'reviews:perform', 'reviews:assign', 'decisions:make',
      'implementation:assign', 'analytics:view', 'ai:evaluate', 'ai:classify', 'ai:execution_details'],
  },
  {
    code: 'IMPLEMENTATION_OWNER', name: 'Implementation owner', description: 'Deliver approved ideas',
    permissions: ['implementation:manage', 'impact:record', 'analytics:view'],
  },
  {
    code: 'ADMIN', name: 'Administrator', description: 'Configure the platform (no committee decisions)',
    permissions: ['ideas:read_all', 'ideas:merge', 'comments:reviewers_only', 'reviews:assign', 'implementation:assign',
      'implementation:manage', 'impact:record', 'analytics:view', 'ai:evaluate', 'ai:classify', 'ai:execution_details',
      'admin:ai_agents', 'admin:ai_models', 'admin:ai_categories', 'admin:users', 'admin:roles', 'admin:departments', 'admin:config', 'audit:read'],
  },
];
