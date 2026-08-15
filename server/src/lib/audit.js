import { db } from '../db.js';

const insert = db.prepare(
  `INSERT INTO audit_logs
     (actor_id, actor_name, target_user_id, target_name, action, entity_type, entity_id, item_name, message, notes)
   VALUES (@actor_id, @actor_name, @target_user_id, @target_name, @action, @entity_type, @entity_id, @item_name, @message, @notes)`
);

/**
 * Writes one audit row. Called from inside the same transaction as the change
 * it describes, so an assignment can never exist without its log entry.
 */
export function logAction({
  actor,
  target = null,
  action,
  entityType,
  entityId = null,
  itemName = '',
  notes = '',
  message = null,
}) {
  const actorLabel = actor ? `${actor.rank || ''} ${actor.name}`.trim() : 'SYSTEM';
  const targetLabel = target ? `${target.rank || ''} ${target.name}`.trim() : '';

  const auto = () => {
    switch (action) {
      case 'assign':
        return `${actorLabel} assigned ${itemName} to ${targetLabel}`;
      case 'remove':
        return `${actorLabel} removed ${itemName} from ${targetLabel}`;
      case 'award':
        return `${actorLabel} awarded ${itemName} to ${targetLabel}`;
      case 'revoke':
        return `${actorLabel} revoked ${itemName} from ${targetLabel}`;
      case 'create':
        return `${actorLabel} created ${entityType} ${itemName}`;
      case 'update':
        return `${actorLabel} updated ${entityType} ${itemName}`;
      case 'deactivate':
        return `${actorLabel} deactivated ${entityType} ${itemName}`;
      case 'activate':
        return `${actorLabel} reactivated ${entityType} ${itemName}`;
      case 'login':
        return `${actorLabel} signed in`;
      default:
        return `${actorLabel} ${action} ${entityType} ${itemName}`.trim();
    }
  };

  insert.run({
    actor_id: actor?.id ?? null,
    actor_name: actorLabel,
    target_user_id: target?.id ?? null,
    target_name: targetLabel,
    action,
    entity_type: entityType,
    entity_id: entityId,
    item_name: itemName,
    message: message ?? auto(),
    notes: notes || '',
  });
}
