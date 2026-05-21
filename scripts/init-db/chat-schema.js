'use strict';

async function ensureChatSchema(connection, helpers) {
  const { ensureColumn, ensureIndex } = helpers;
  console.log('[init-db] 初始化 conversations 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS conversations (
      id                       BIGINT PRIMARY KEY AUTO_INCREMENT,
      user_id                  BIGINT NOT NULL,
      character_id             BIGINT NOT NULL,
      parent_conversation_id   BIGINT NULL,
      branched_from_message_id BIGINT NULL,
      current_message_id       BIGINT NULL,
      selected_model_mode      VARCHAR(64) NOT NULL DEFAULT 'standard',
      title                    VARCHAR(200) NULL,
      status                   ENUM('active','archived','deleted') DEFAULT 'active',
      deleted_at               DATETIME NULL,
      last_message_at          DATETIME NULL,
      created_at               DATETIME NOT NULL,
      updated_at               DATETIME NOT NULL,
      CONSTRAINT fk_conversations_user      FOREIGN KEY (user_id)      REFERENCES users(id)      ON DELETE CASCADE,
      CONSTRAINT fk_conversations_character FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await ensureColumn(
    'conversations',
    'parent_conversation_id',
    'parent_conversation_id BIGINT NULL'
  );
  await ensureColumn(
    'conversations',
    'branched_from_message_id',
    'branched_from_message_id BIGINT NULL'
  );
  await ensureColumn('conversations', 'current_message_id', 'current_message_id BIGINT NULL');
  await ensureColumn(
    'conversations',
    'selected_model_mode',
    "selected_model_mode VARCHAR(64) NOT NULL DEFAULT 'standard'"
  );
  await connection.query(`
    ALTER TABLE \`conversations\`
    MODIFY COLUMN \`selected_model_mode\` VARCHAR(64) NOT NULL DEFAULT 'standard'
  `);
  await ensureColumn('conversations', 'deleted_at', 'deleted_at DATETIME NULL');
  await ensureIndex('conversations', 'idx_conversations_parent', '(parent_conversation_id)');
  await ensureIndex(
    'conversations',
    'idx_conversations_user_status_updated',
    '(user_id, status, updated_at, id)'
  );
  await ensureIndex(
    'conversations',
    'idx_conversations_character_status',
    '(character_id, status, id)'
  );
  await ensureIndex(
    'conversations',
    'idx_conversations_branch_message',
    '(branched_from_message_id)'
  );
  await ensureIndex('conversations', 'idx_conversations_current_message', '(current_message_id)');

  console.log('[init-db] 初始化 messages 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id                     BIGINT PRIMARY KEY AUTO_INCREMENT,
      conversation_id        BIGINT NOT NULL,
      sender_type            ENUM('user','character','system') NOT NULL,
      content                LONGTEXT NOT NULL,
      sequence_no            INT NOT NULL,
      parent_message_id      BIGINT NULL,
      branch_from_message_id BIGINT NULL,
      edited_from_message_id BIGINT NULL,
      prompt_kind            ENUM('normal','regenerate','branch','edit','optimized','replay','conversation-start','first-message') NOT NULL DEFAULT 'normal',
      metadata_json          JSON NULL,
      status                 ENUM('success','failed','streaming') DEFAULT 'success',
      deleted_at             DATETIME NULL,
      created_at             DATETIME NOT NULL,
      CONSTRAINT fk_messages_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      INDEX idx_messages_conversation_sequence (conversation_id, sequence_no)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await ensureColumn('messages', 'parent_message_id', 'parent_message_id BIGINT NULL');
  await ensureColumn('messages', 'branch_from_message_id', 'branch_from_message_id BIGINT NULL');
  await ensureColumn('messages', 'edited_from_message_id', 'edited_from_message_id BIGINT NULL');
  await ensureColumn(
    'messages',
    'prompt_kind',
    "prompt_kind ENUM('normal','regenerate','branch','edit','optimized','replay','conversation-start','first-message') NOT NULL DEFAULT 'normal'"
  );
  await ensureColumn('messages', 'metadata_json', 'metadata_json JSON NULL');
  await ensureColumn('messages', 'deleted_at', 'deleted_at DATETIME NULL');
  await ensureIndex('messages', 'idx_messages_parent', '(parent_message_id)');
  await ensureIndex(
    'messages',
    'idx_messages_conversation_deleted_id',
    '(conversation_id, deleted_at, id)'
  );
  await ensureIndex(
    'messages',
    'idx_messages_conversation_deleted_sequence',
    '(conversation_id, deleted_at, sequence_no, id)'
  );
  await ensureIndex('messages', 'idx_messages_branch_from', '(branch_from_message_id)');
  await ensureIndex('messages', 'idx_messages_edited_from', '(edited_from_message_id)');
  await connection.query(`
    ALTER TABLE \`messages\`
    MODIFY COLUMN \`prompt_kind\`
      ENUM('normal','regenerate','branch','edit','optimized','replay','conversation-start','first-message')
      NOT NULL DEFAULT 'normal'
  `);
  console.log('[init-db]   ~ messages.prompt_kind ENUM 已确认完整');
}

module.exports = { ensureChatSchema };
