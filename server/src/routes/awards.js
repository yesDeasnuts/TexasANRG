import { makeCatalogRouter } from './catalog.js';

export const AWARD_CATEGORIES = [
  'decoration',
  'service',
  'campaign',
  'expeditionary',
  'unit',
  'ribbon',
];

export default makeCatalogRouter({
  table: 'awards',
  joinTable: 'user_awards',
  fkColumn: 'award_id',
  categoryField: 'category',
  categories: AWARD_CATEGORIES,
  folder: 'awards',
  entityType: 'award',
  perms: { view: 'view_awards', manage: 'manage_awards' },
  extraFields: ['allow_multiple', 'precedence'],
  orderBy: 'precedence, name',
});
