import { makeCatalogRouter } from './catalog.js';

export const BADGE_TYPES = ['qualification', 'combat', 'specialty', 'tab'];

export default makeCatalogRouter({
  table: 'badges',
  joinTable: 'user_badges',
  fkColumn: 'badge_id',
  categoryField: 'type',
  categories: BADGE_TYPES,
  folder: 'badges',
  entityType: 'badge',
  perms: { view: 'view_badges', manage: 'manage_badges' },
});
