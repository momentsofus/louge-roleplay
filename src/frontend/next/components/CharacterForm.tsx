import { assetUrl } from '@/lib/backend';
import { backendAction } from '@/lib/routes';
import type { CharacterFormData } from '@/lib/scrape';

function Field({ label, note, children, large = false }: { label: string; note?: string; children: React.ReactNode; large?: boolean }) {
  return <div className={`field-block${large ? ' field-block--large' : ''}`}><span>{label}</span>{children}{note ? <small>{note}</small> : null}</div>;
}

export function CharacterForm({ form }: { form: CharacterFormData }) {
  const action = form.mode === 'edit' && form.id ? backendAction(`/characters/${form.id}/edit`) : backendAction('/characters/new');
  return (
    <section className="editor-section">
      <div className="editor-intro">
        <p className="eyebrow">{form.mode === 'edit' ? '整理角色' : '新角色'}</p>
        <h1>{form.mode === 'edit' ? '编辑角色' : '创建角色'}</h1>
        <p className="hero__lead">写下角色资料、场景和开场白。保存后，就可以带着这份设定开始新的对话。</p>
      </div>
      <form className="form-card character-form" method="POST" action={action} encType="multipart/form-data">
        <Field label="角色名"><input id="name" name="name" required maxLength={5000} defaultValue={form.name} placeholder="比如：沈砚、阿迟、旧书店老板" /></Field>
        <Field label="一句话简介" note="让别人快速了解这个角色。"><textarea id="summary" name="summary" maxLength={5000} defaultValue={form.summary} placeholder="用一句话说明角色定位。" /></Field>
        <Field label="角色" note="写清身份、定位，以及和你的关系。"><textarea id="role" name="role" maxLength={5000} defaultValue={form.role} placeholder="他是谁？他和你是什么关系？" /></Field>
        <Field label="性格描述" note="可以写说话方式、习惯、边界和在意的事。" large><textarea id="traitDescription" name="traitDescription" maxLength={5000} defaultValue={form.traitDescription} placeholder="说明角色性格和表达方式。" /></Field>
        <Field label="当前场景"><textarea id="currentScene" name="currentScene" maxLength={5000} defaultValue={form.currentScene} placeholder="此刻你们在哪里，正在发生什么？" /></Field>
        <Field label="当前背景"><textarea id="currentBackground" name="currentBackground" maxLength={5000} defaultValue={form.currentBackground} placeholder="写下前情、关系变化或世界背景。" /></Field>
        <Field label="标签" note="用逗号分隔，比如：奇幻、治愈、日常。"><input id="tags" name="tags" maxLength={5000} defaultValue={form.tagsText} placeholder="奇幻、治愈、日常" /></Field>
        <div className="form-row">
          <Field label="是否公开"><select id="visibility" name="visibility" defaultValue={form.visibility}><option value="public">公开，出现在公开角色页</option><option value="private">私有，只有我能看到</option></select></Field>
          <Field label="成人内容"><select id="isNsfw" name="isNsfw" defaultValue={form.isNsfw ? '1' : '0'}><option value="0">否</option><option value="1">是，默认隐藏</option></select></Field>
        </div>
        <div className="media-upload-grid">
          <Field label="角色头像（可选）" note="支持 jpg、png、webp、gif。">
            {form.avatarImagePath ? <picture><img className="upload-preview-img upload-preview-img--avatar" src={assetUrl(form.avatarImagePath)} alt="当前角色头像" /></picture> : null}
            <input id="avatarImage" name="avatarImage" type="file" accept="image/png,image/jpeg,image/webp,image/gif" />
          </Field>
          <Field label="对话背景图（可选）" note="不上传就使用默认背景。">
            {form.backgroundImagePath ? <picture><img className="upload-preview-img" src={assetUrl(form.backgroundImagePath)} alt="当前对话背景" /></picture> : null}
            <input id="backgroundImage" name="backgroundImage" type="file" accept="image/png,image/jpeg,image/webp,image/gif" />
          </Field>
        </div>
        <Field label="开场白" note="新对话开始时，角色会先说这句话。" large><textarea id="firstMessage" name="firstMessage" maxLength={5000} defaultValue={form.firstMessage} placeholder="写下角色开口的第一句话。" /></Field>
        <section className="sub-panel">
          <h2>补充规则</h2>
          <p>需要额外强调的设定可以写在这里；不需要也可以留空。</p>
          {[...form.extraItems, { key: '', value: '', isEnabled: true }].map((item) => (
            <div className="extra-rule" key={`${item.key}-${item.value}-${item.isEnabled ? 'enabled' : 'disabled'}`}>
              <input name="extraPromptItemKey" maxLength={5000} defaultValue={item.key} placeholder="标题，比如：世界规则" />
              <textarea name="extraPromptItemValue" rows={3} maxLength={5000} defaultValue={item.value} placeholder="补充内容" />
              <select name="extraPromptItemEnabled" defaultValue={item.isEnabled ? '1' : '0'}><option value="1">启用</option><option value="0">停用</option></select>
            </div>
          ))}
        </section>
        <button className="button" type="submit">{form.mode === 'edit' ? '保存角色' : '创建角色'}</button>
      </form>
      {form.mode === 'edit' && form.id ? <div className="danger-zone-next"><form method="POST" action={backendAction(`/conversations/start/${form.id}`)}><button className="button button--ghost" type="submit">开启新对话</button></form><form method="POST" action={backendAction(`/characters/${form.id}/delete`)}><button className="button button--ghost danger-btn" type="submit">删除这个角色</button></form></div> : null}
    </section>
  );
}
